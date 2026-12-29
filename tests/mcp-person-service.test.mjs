import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createMcpPersonService } from '../src/identity/mcp-person.mjs';
import { parseServices, tokenHash } from '../src/permissions.mjs';

const PERSON = '11111111-1111-4111-8111-111111111111';
const PLANE = '22222222-2222-4222-8222-222222222222';
const GEN = '33333333-3333-4333-8333-333333333333', AGENTS = '44444444-4444-4444-8444-444444444444';
const TOKEN = 'synthetic-person-' + 'a'.repeat(40), OTHER = 'synthetic-other-' + 'b'.repeat(40);
const path = `/internal/identity/v1/people/${PERSON}/mcp`;

test('person service is disabled by default and requires its independent scope', async t => {
  const row = { id: PERSON, status: 'active', plane_user_id: null, plane_link_generation: null,
    agents_generation: AGENTS, name: 'Synthetic', is_guest: false };
  let enabled = false, proxy = true;
  const services = parseServices(JSON.stringify({
    person: { token_sha256: tokenHash(TOKEN), apps: [], scopes: ['identidad:person'] },
    other: { token_sha256: tokenHash(OTHER), apps: ['*'], scopes: ['identidad:resolve'] },
  }));
  const db = { query: async () => [row] }, membership = { resolve: async (_, legacy) => legacy };
  const server = createServer(async (req, res) => {
    if (!await createMcpPersonService({ company: () => 'Empresa Ejemplo', db, membership, enabled, services, isProxy: async () => proxy })(req, res)) res.writeHead(418).end();
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = (suffix = path, token = TOKEN, method = 'GET') => fetch(origin + suffix, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
  assert.equal((await get()).status, 404);
  enabled = true;
  assert.equal((await get(path, '')).status, 401);
  assert.equal((await get(path, OTHER)).status, 403);
  assert.equal((await get(path, TOKEN, 'POST')).status, 405);
  assert.equal((await get(path + '?x=1')).status, 400);
  assert.deepEqual(await (await get()).json(), { schema_version: 'oiksys.mcp-person.v1', user_id: PERSON,
    status: 'active', member_type: 'team', display_name: 'Synthetic', agents_generation: AGENTS, plane: null, company: 'Empresa Ejemplo' });
  row.plane_user_id = PLANE; row.plane_link_generation = GEN;
  assert.deepEqual((await (await get()).json()).plane, { linked: true, plane_user_id: PLANE, generation: GEN });
  row.plane_link_generation = null;
  assert.equal((await get()).status, 503);
  row.plane_link_generation = GEN;
  row.name = 'synthetic@example.test';
  assert.equal((await (await get()).json()).display_name, '');
  // Without its generation nobody could tell a connection that is over: it is not an answer.
  row.agents_generation = null;
  assert.equal((await get()).status, 503);
  row.agents_generation = AGENTS;
  row.status = 'disabled';
  assert.equal((await get()).status, 404);
  proxy = false;
  assert.equal((await get()).status, 404);
});
