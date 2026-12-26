import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { testDb } from '../test-support/pg.mjs';
import { IdentityMap } from '../src/auth-oidc/identity-map.mjs';
import { createPlaneIdentityService } from '../src/identity/resolve-plane.mjs';
import { parseServices, tokenHash } from '../src/permissions.mjs';

const ADMIN = '00000000-0000-4000-8000-000000000001';
const PLANE = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
const ISSUER = 'https://id.example.test/realms/oiksys/';
const TOKEN = 'mcp-' + 'm'.repeat(40), WILDCARD = 'apps-' + 'a'.repeat(40);
const URL = '/internal/identity/v1/plane/';

async function fixture(t, { proxy = true, configured = true } = {}) {
  const db = await testDb(t);
  const map = new IdentityMap({ db, now: () => 42 });
  const services = configured ? parseServices(JSON.stringify({
    mcp: { token_sha256: tokenHash(TOKEN), apps: ['*'], scopes: ['identidad:resolve'] },
    other: { token_sha256: tokenHash(WILDCARD), apps: ['*'] },
  })) : null;
  const handler = createPlaneIdentityService({ db, services, isProxy: async () => proxy });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = (path = URL + PLANE, token = TOKEN, init = {}) => fetch(origin + path, {
    ...init, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...init.headers },
  });
  return { db, map, get };
}

test('resolves an active link other than Plane\'s and changes the generation when it is created again', async t => {
  const { db, map, get } = await fixture(t);
  const { id } = await map.createUser(ISSUER, 'synthetic-sub', ADMIN);
  assert.notEqual(id, PLANE);
  await map.linkPlane(id, PLANE, ADMIN);
  const response = await get();
  assert.equal(response.status, 200);
  const first = await response.json();
  assert.equal(first.schema_version, 'oiksys.plane-persona.v1');
  assert.equal(first.user_id, id);
  assert.match(first.generation, /^[0-9a-f-]{36}$/);
  assert.equal((await (await get()).json()).generation, first.generation);
  await db.run("UPDATE oiksys_users SET plane_link_generation=gen_random_uuid() WHERE id=$1", [id]);
  assert.equal((await (await get()).json()).generation, first.generation, 'the generation cannot change without changing the link');
  await db.run('UPDATE oiksys_users SET plane_user_id=NULL WHERE id=$1', [id]);
  assert.equal((await get()).status, 404);
  await map.linkPlane(id, PLANE, ADMIN);
  assert.notEqual((await (await get()).json()).generation, first.generation);
  await map.setStatus(id, 'disabled', ADMIN);
  assert.equal((await get()).status, 404);
  await map.setStatus(id, 'active', ADMIN);
  await map.unlink(ISSUER, 'synthetic-sub', ADMIN);
  assert.equal((await get()).status, 200, 'the link with Plane is independent of the login of the identity service');
});

test('the capability is independent of the apps and requires the exact peer, credential, method and route', async t => {
  const { map, get } = await fixture(t);
  await map.linkPlaneUser(ISSUER, 'synthetic-sub', PLANE, ADMIN);
  assert.equal((await get()).status, 200);
  const noScope = await get(URL + PLANE, WILDCARD);
  assert.equal(noScope.status, 403, 'apps:* does not grant identidad:resolve');
  assert.deepEqual(await noScope.json(), { error: { code: 'scope_forbidden' } });
  assert.equal((await get(URL + PLANE, '')).status, 401);
  assert.equal((await get(URL + PLANE + '?x=1')).status, 400);
  assert.equal((await get(URL + 'invalid')).status, 400);
  assert.equal((await get(URL + PLANE, TOKEN, { method: 'POST' })).status, 405);
  assert.equal((await get(URL + OTHER)).status, 404);
  const outside = await fixture(t, { proxy: false });
  assert.equal((await outside.get()).status, 404);
  const disabled = await fixture(t, { configured: false });
  assert.equal((await disabled.get()).status, 404);
  assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: tokenHash(TOKEN), apps: ['*'], scopes: ['inventado'] } })));
  assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: tokenHash(TOKEN), apps: ['*'], scopes: ['identidad:resolve', 'identidad:resolve'] } })));
});

test('a failure of the BFF answers 503 with no internal data', async t => {
  const services = parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(TOKEN), apps: [], scopes: ['identidad:resolve'] } }));
  const handler = createPlaneIdentityService({ db: { query: async () => { throw new Error('synthetic sensitive detail'); } },
    services, isProxy: async () => true });
  const server = createServer(async (req, res) => { await handler(req, res); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}${URL}${PLANE}`,
    { headers: { authorization: 'Bearer ' + TOKEN } });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: { code: 'unavailable' } });
});
