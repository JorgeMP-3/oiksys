import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from '../test-support/pg.mjs';
import { createPersonalTokens } from '../src/personal-tokens.mjs';
import { createBffServer } from '../src/server.mjs';
import { createIdentitySigner } from '../src/identity/jwt.mjs';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tempDir } from '../test-support/tmp.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { wholeList } from '../test-support/whole-list.mjs';

test('personal token storage never stores the secret and enforces ownership, expiry and the active limit', async t => {
  const db = await testDb(t);
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ('person-a','active',0),('person-b','active',0)");
  let at = 1000000;
  const tokens = createPersonalTokens(db, () => at);
  const first = await tokens.create('person-a', { hours: 1, scope: [{ id: 'bff.my-tools', version: '1' }] });
  assert.match(first.token, /^oks_pat_[A-Za-z0-9_-]{43}$/);
  assert.equal(first.prefix, first.token.slice(0, 12));
  assert.equal((await tokens.lookup(first.token)).person_id, 'person-a');
  assert.ok(!JSON.stringify(await db.query('SELECT * FROM personal_tokens')).includes(first.token));
  await tokens.create('person-a');
  await tokens.create('person-a');
  await assert.rejects(tokens.create('person-a'), { status: 409 });
  assert.equal(await tokens.revoke(first.id, 'person-b', 'person-b'), false);
  assert.equal(await tokens.revoke(first.id, 'person-a', 'person-a'), true);
  assert.equal(await tokens.lookup(first.token), null);
  const last = await tokens.create('person-a', { hours: 1 });
  at += 3600000;
  assert.equal(await tokens.lookup(last.token), null);
  assert.equal((await tokens.list('person-b')).items.length, 0);
  assert.deepEqual((await db.query('SELECT action FROM personal_token_audit ORDER BY id')).map(row => row.action), ['create', 'create', 'create', 'revoke', 'create']);
  await assert.rejects(tokens.create('person-a', { hours: 25 }), { status: 400 });
  const rateToken = await tokens.create('person-b');
  for (let i = 0; i < 60; i++) assert.equal(await tokens.takeRate(rateToken), true);
  assert.equal(await tokens.takeRate(rateToken), false);
  at += 60000;
  assert.equal(await tokens.takeRate(rateToken), true);
});

test('token-only kit reads bind assertions to the token, enforce versions and stop on revocation', async t => {
  const db = await testDb(t), person = '00000000-0000-4000-8000-000000000001', now = Date.now();
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [person]);
  await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Synthetic',false)", [person]);
  const tokens = createPersonalTokens(db, () => now);
  const token = await tokens.create(person, { scope: [{ id: 'anuncios.test', version: '1' }, { id: 'anuncios.test', version: '2' }, { id: 'bff.my-permissions', version: '1' }] });
  const otherPerson = '00000000-0000-4000-8000-000000000002';
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [otherPerson]);
  await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Other',false)", [otherPerson]);
  await db.run("INSERT INTO local_membership(user_id,member_type) VALUES ($1,'team'),($2,'team')", [person, otherPerson]);
  await db.run("INSERT INTO permisos_persona (user_id,app,action,clients,updated_by,updated_at) VALUES ($1,'mcp','leer',$2,$1,0)", [person, '"*"']);
  const registry = new ClientRegistry(db, () => now);
  const clientA = await registry.create(person, { name: 'Synthetic A', plane_project_id: '11111111-1111-4111-8111-111111111111' }, async () => true);
  const clientB = await registry.create(person, { name: 'Synthetic B', plane_project_id: '22222222-2222-4222-8222-222222222222' }, async () => true);
  await db.run("INSERT INTO permisos_persona (user_id,app,action,clients,updated_by,updated_at) VALUES ($1,'anuncios','leer',$2,$1,0),($3,'anuncios','leer',$4,$3,0)",
    [person, JSON.stringify(['11111111-1111-4111-8111-111111111111']), otherPerson, JSON.stringify(['22222222-2222-4222-8222-222222222222'])]);
  await wholeList(db, { people: [person, otherPerson] });
  const otherToken = await tokens.create(otherPerson);
  const cap = (id, version, owner, access = 'persona') => ({ id, version, dueno: owner, contrato: 'test.v1', documento: 'https://example.test/test', tipo: 'lectura', acceso: access, visibilidad: 'equipo', estabilidad: 'estable', datos_personales: false, por_cliente: false, permisos: access === 'propio' ? [] : ['anuncios:leer'] });
  const operation = c => ({ get: { operationId: c.id, summary: 'Synthetic', 'x-oiksys-capacidad': c } });
  const action = { ...cap('anuncios.action', '1', 'anuncios'), tipo: 'accion', consumidores: [], permisos: ['anuncios:editar'],
    accion: { vista_previa: true, confirmacion: 'confirm_token', idempotencia: 'Idempotency-Key', auditoria: 'actor', deshacer: false, efecto_externo: null } };
  const catalogue = () => ({ oiksys_sha: 'a'.repeat(40), catalogo: { openapi: '3.1.0', info: { 'x-oiksys-catalogo': 'oiksys-capacidades.v1' }, paths: {
    '/api/anuncios/v1/test': operation(cap('anuncios.test', '1', 'anuncios')),
    '/api/anuncios/v2/test': operation(cap('anuncios.test', '2', 'anuncios')),
    '/api/bff/v1/my-permissions': operation(cap('bff.my-permissions', '1', 'bff', 'propio')),
    '/api/anuncios/v1/other': operation(cap('anuncios.other', '1', 'anuncios')),
    '/api/anuncios/v1/action': { post: { operationId: action.id, summary: 'Synthetic action', 'x-oiksys-capacidad': action } },
  } } });
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, kid: 'test' });
  const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));
  let assertion, target, capabilities, redirect = false;
  const server = createBffServer({ key: randomBytes(32), secret: 's'.repeat(40), ownerIds: [person], matrix, workspace: 'demo', dist: await tempDir(t, 'token-'), personalTokens: true, membershipMode: '1', clientsPanel: '1',
    identity: { signer, isInternalRequest: async () => true } }, { db, now: () => now, catalogue, fetchImpl: async (url, options) => {
    target = String(url); assertion = options.headers['x-oiksys-identity'];
    assert.equal(options.redirect, 'manual');
    if (redirect) return new Response(null, { status: 302, headers: { location: 'http://elsewhere.invalid/' } });
    const read = await fetch(base + '/internal/identity/v1/me', { headers: { 'x-oiksys-identity': assertion } });
    const me = await read.json(); capabilities = me.capabilities;
    return Response.json({ identity: signer.verify(assertion, now).sub, clients: me.clientes });
  } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const read = (path, secret = token.token) => fetch(base + '/api/kit/v1/capacidades/' + path, { headers: { authorization: 'Bearer ' + secret } });
  const actionToken = await tokens.create(person, { scope: [{ id: 'anuncios.action', version: '1' }] });
  assert.equal((await read('anuncios.action/1', actionToken.token)).status, 403);
  assert.equal((await fetch(base + '/api/kit/v1/capacidades/anuncios.action/1', { method: 'POST', headers: { authorization: 'Bearer ' + actionToken.token } })).status, 405);
  assert.equal((await fetch(base + '/api/kit/v1/capacidades/anuncios.test/1')).status, 401);
  const firstRead = await read('anuncios.test/1');
  assert.equal(firstRead.status, 200);
  assert.deepEqual(await firstRead.json(), { identity: person, clients: [{ id: clientA.id, nivel: 'read' }] });
  assert.equal(target, 'http://proxy:8081/api/anuncios/v1/test');
  assert.equal(signer.verify(assertion, now).canal, 'token_personal');
  assert.deepEqual(capabilities, { manage_people: false, see_clients: false }, 'the owner administers, and their token does not say so');
  const me = () => fetch(base + '/internal/identity/v1/me', { headers: { 'x-oiksys-identity': assertion } });
  assert.equal((await me()).status, 200);
  await db.run("UPDATE local_membership_mode SET mode='0' WHERE id=1");
  assert.equal((await me()).status, 401);
  assert.equal((await read('anuncios.test/1')).status, 503);
  await db.run("UPDATE local_membership_mode SET mode='1' WHERE id=1");
  assert.equal((await read('anuncios.test/2')).status, 200);
  assert.equal(target, 'http://proxy:8081/api/anuncios/v2/test');
  assert.equal((await read('anuncios.test/3')).status, 403);
  assert.equal((await read('anuncios.other/1')).status, 403);
  assert.equal((await read('bff.my-permissions/1')).status, 200);
  const otherRead = await read('bff.my-permissions/1', otherToken.token);
  assert.equal(otherRead.status, 200);
  assert.notDeepEqual(await otherRead.json(), await (await read('bff.my-permissions/1')).json());
  assert.deepEqual(await (await read('anuncios.test/1', otherToken.token)).json(), { identity: otherPerson, clients: [{ id: clientB.id, nivel: 'read' }] });
  const otherAssertion = assertion;
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [otherPerson]);
  assert.equal((await fetch(base + '/internal/identity/v1/me', { headers: { 'x-oiksys-identity': otherAssertion } })).status, 401);
  assert.equal((await read('anuncios.test/1', otherToken.token)).status, 401);
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [otherPerson]);
  redirect = true;
  assert.equal((await read('anuncios.test/1')).status, 502);
  await tokens.revoke(token.id, person, person);
  assert.equal((await read('anuncios.test/1')).status, 401);
  assert.equal((await me()).status, 401);
  for (let i = 0; i < 59; i++) assert.equal((await read('not.in-catalogue/1', otherToken.token)).status, i < 58 ? 403 : 429);
  const history = (await tokens.audit(otherPerson, { limit: 200 })).items;
  assert.ok(history.some(event => event.action === 'use' && event.capability === 'anuncios.test@1' && event.status === 200));
  assert.ok(history.some(event => event.action === 'use' && event.status === 429));
  assert.ok(history.some(event => event.action === 'use' && event.status === 401));
});

test('management requires a team session and recent explicit reauthentication', async t => {
  const db = await testDb(t), now = Date.now(), team = '00000000-0000-4000-8000-000000000011', guest = '00000000-0000-4000-8000-000000000012';
  for (const [id, isGuest] of [[team, false], [guest, true]]) {
    await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [id]);
    await db.run('INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,$3)', [id, 'Synthetic', isGuest]);
    await db.run('INSERT INTO local_membership (user_id,member_type) VALUES ($1,$2)', [id, isGuest ? 'client' : 'team']);
    await db.run('INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$3,0)', ['https://id.test/', id, id]);
  }
  const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));
  const config = { key: randomBytes(32), secret: 's'.repeat(40), ownerIds: [team], matrix, workspace: 'demo', dist: await tempDir(t, 'token-management-'),
    oidc: { signIn: false, client: { issuer: 'https://id.test/' } } };
  async function start(enabled, membershipMode = '1', panelClients = '1') {
    const server = createBffServer({ ...config, personalTokens: enabled, membershipMode, clientsPanel: panelClients }, { db, now: () => now });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    return { server, base: `http://127.0.0.1:${server.address().port}` };
  }
  const off = await start(false);
  assert.equal((await fetch(off.base + '/api/bff/v1/personal-tokens')).status, 404);
  assert.equal((await fetch(off.base + '/api/kit/v1/capacidades/bff.my-permissions/1')).status, 404);
  assert.equal((await fetch(off.base + '/api/admin/personal-tokens')).status, 404);
  const legacy = await start(true, '0');
  const legacySession = await legacy.server.sessionStore.create({ provider: 'oidc', issuer: 'https://id.test/', subject: team, user: { id: team }, name: 'Synthetic', mfa: true, reauthenticatedAt: now });
  const legacyCreate = await fetch(legacy.base + '/api/bff/v1/personal-tokens', { method: 'POST', headers: { cookie: `__Host-nexo=${legacySession.cookie}`, origin: 'https://oiksys.example', 'x-csrf-token': legacySession.csrf, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(legacyCreate.status, 503); assert.equal((await legacyCreate.json()).error.code, 'token_no_disponible');
  const legacyToken = await createPersonalTokens(db, () => now).create(team);
  const legacyRead = await fetch(legacy.base + '/api/kit/v1/capacidades/bff.my-permissions/1', { headers: { authorization: 'Bearer ' + legacyToken.token } });
  assert.equal(legacyRead.status, 503); assert.equal((await legacyRead.json()).error.code, 'token_no_disponible');
  const noPanel = await start(true, '1', '0');
  const noPanelSession = await noPanel.server.sessionStore.create({ provider: 'oidc', issuer: 'https://id.test/', subject: team, user: { id: team }, name: 'Synthetic', mfa: true, reauthenticatedAt: now });
  const noPanelCreate = await fetch(noPanel.base + '/api/bff/v1/personal-tokens', { method: 'POST', headers: { cookie: `__Host-nexo=${noPanelSession.cookie}`, origin: 'https://oiksys.example', 'x-csrf-token': noPanelSession.csrf, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noPanelCreate.status, 503); assert.equal((await noPanelCreate.json()).error.code, 'token_no_disponible');
  const noPanelRead = await fetch(noPanel.base + '/api/kit/v1/capacidades/bff.my-permissions/1', { headers: { authorization: 'Bearer ' + legacyToken.token } });
  assert.equal(noPanelRead.status, 503); assert.equal((await noPanelRead.json()).error.code, 'token_no_disponible');
  const { server, base } = await start(true);
  async function session(id, recent) { return server.sessionStore.create({ provider: 'oidc', issuer: 'https://id.test/', subject: id, user: { id }, name: 'Synthetic', mfa: true, ...(recent ? { reauthenticatedAt: now } : {}) }); }
  async function create(s) { return fetch(base + '/api/bff/v1/personal-tokens', { method: 'POST', headers: { cookie: `__Host-nexo=${s.cookie}`, origin: 'https://oiksys.example', 'x-csrf-token': s.csrf, 'content-type': 'application/json' }, body: '{}' }); }
  // The reason goes with the refusal when the person can do something about it: sign in again, or revoke one.
  const refused = async response => [response.status, (await response.json()).error];
  assert.deepEqual(await refused(await create(await session(team, false))), [403, { code: 'reauthentication_required' }]);
  assert.deepEqual(await refused(await create(await session(guest, true))), [403, 'forbidden']);
  const ownerSession = await session(team, true);
  // The page asks for the tokens only where the session says they are on, and only for the team.
  const signal = async (at, s) => (await (await fetch(at + '/auth/session', { headers: { cookie: `__Host-nexo=${s.cookie}` } })).json()).capabilities.personal_tokens;
  assert.equal(await signal(base, ownerSession), true);
  assert.equal(await signal(base, await session(guest, true)), undefined);
  assert.equal(await signal(off.base, ownerSession), undefined);
  const ok = await create(ownerSession);
  assert.equal(ok.status, 201);
  const issued = await ok.json(); assert.match(issued.token, /^oks_pat_/);
  const headers = { cookie: `__Host-nexo=${ownerSession.cookie}`, origin: 'https://oiksys.example', 'x-csrf-token': ownerSession.csrf };
  const listing = await fetch(base + '/api/admin/personal-tokens', { headers });
  assert.equal(listing.status, 200);
  assert.ok((await listing.json()).tokens.some(token => token.id === issued.id));
  // Three at once: the fourth says it is the limit. This person already had the one of `legacyToken`.
  assert.equal((await create(ownerSession)).status, 201);
  assert.deepEqual(await refused(await create(ownerSession)), [409, { code: 'token_limit' }]);
  assert.equal((await fetch(base + '/api/admin/personal-tokens?part=audit&limit=201', { headers })).status, 400);
  assert.equal((await fetch(base + '/api/admin/personal-tokens?part=audit&cursor=invalid', { headers })).status, 400);
  assert.equal((await fetch(base + '/api/admin/personal-tokens?part=tokens&part=audit', { headers })).status, 400);
  await db.run(`INSERT INTO personal_token_audit(token_id,prefix,person_id,actor_id,action,status,at)
    SELECT $1,'oks_pat_test',$2,$2,'use',200,$3::bigint FROM generate_series(1,12000)`, [issued.id, team, now]);
  const guestToken = await createPersonalTokens(db, () => now).create(guest);
  for (const route of ['/api/bff/v1/personal-tokens', '/api/admin/personal-tokens']) {
    const response = await fetch(base + route, { headers });
    const bodyText = await response.text(), body = JSON.parse(bodyText);
    assert.equal(response.status, 200); assert.equal(body.audit.length, 50); assert.ok(body.audit_next);
    assert.ok(Buffer.byteLength(bodyText) < 40000);
    const next = await (await fetch(`${base}${route}?${new URLSearchParams({ part: 'audit', cursor: body.audit_next, limit: '200' })}`, { headers })).json();
    assert.equal(next.audit.length, 200);
    assert.ok(next.audit.every(event => !body.audit.some(previous => previous.id === event.id)));
    if (route.includes('/bff/')) assert.ok([...body.audit, ...next.audit].every(event => event.person_id === team));
    else assert.ok(body.audit.some(event => event.token_id === guestToken.id));
  }
  assert.equal((await fetch(base + '/api/admin/personal-tokens/' + issued.id, { method: 'DELETE', headers })).status, 200);
});

test('token and audit pages are bounded, stable on tied timestamps, and scoped by owner', async t => {
  const db = await testDb(t), at = 1700000000000;
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ('person-a','active',0),('person-b','active',0)");
  await db.run(`INSERT INTO personal_tokens(id,token_hash,prefix,person_id,created_at,expires_at)
    SELECT lpad(n::text,8,'0')||'-0000-4000-8000-000000000000', md5(n::text), 'oks_pat_test',
      CASE WHEN n<=230 THEN 'person-a' ELSE 'person-b' END, $1::bigint, $1::bigint+3600000 FROM generate_series(1,231) n`, [at]);
  await db.run(`INSERT INTO personal_token_audit(token_id,prefix,person_id,actor_id,action,status,at)
    SELECT '00000001-0000-4000-8000-000000000000','oks_pat_test', 'person-a','person-a','use',200,$1
      FROM generate_series(1,12000)`, [at]);
  await db.run(`INSERT INTO personal_token_audit(token_id,prefix,person_id,actor_id,action,status,at)
    VALUES ('00000231-0000-4000-8000-000000000000','oks_pat_test','person-b','person-b','use',200,$1)`, [at]);
  const store = createPersonalTokens(db, () => at);
  const firstTokens = await store.list('person-a');
  assert.equal(firstTokens.items.length, 50); assert.ok(firstTokens.next);
  const tokenIds = []; let tokenPage = firstTokens;
  while (tokenPage) { tokenIds.push(...tokenPage.items.map(item => item.id)); tokenPage = tokenPage.next ? await store.list('person-a', { after: tokenPage.next, limit: 200 }) : null; }
  assert.equal(tokenIds.length, 230); assert.equal(new Set(tokenIds).size, 230);
  assert.ok(tokenIds.every((id, index) => index === 0 || tokenIds[index - 1] > id));
  const first = await store.audit('person-a');
  assert.equal(first.items.length, 50); assert.ok(first.next);
  const eventIds = []; let page = first;
  while (page) { eventIds.push(...page.items.map(item => item.id)); page = page.next ? await store.audit('person-a', { after: page.next, limit: 200 }) : null; }
  assert.equal(eventIds.length, 12000); assert.equal(new Set(eventIds).size, 12000);
  assert.ok(eventIds.every((id, index) => index === 0 || BigInt(eventIds[index - 1]) > BigInt(id)));
  assert.equal((await store.audit('person-b')).items.length, 1);
  assert.equal((await store.list(null, { limit: 200 })).items.length, 200);
  await assert.rejects(store.audit('person-a', { limit: 201 }), { status: 400 });
  await assert.rejects(store.list('person-a', { after: first.next }), { status: 400 });
});
