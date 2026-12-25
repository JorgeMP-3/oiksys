import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, GUEST, bff } from '../test-support/tools.mjs';

const path = '/api/bff/v1/my-pieces';
test('session, team and Plane failures are enforced by the route', async t => {
  let unavailable = false;
  const app = await bff(t, { planeFetch: async () => unavailable ? new Response('{}', { status: 503 }) : Response.json({
    schema_version: 'nexo-estudio.v2', pending: [], to_review: [], next_cursor: { pending: null, to_review: null },
  }) });
  const team = await app.signIn(ANA), guest = await app.signIn(GUEST);
  assert.equal((await app.request(path, null)).status, 401);
  assert.equal((await app.request(path, guest)).status, 403);
  assert.equal((await app.request(path + '?other=1', team)).status, 400);
  const response = await app.request(path, team);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal((await response.json()).vinculado, true);
  unavailable = true;
  assert.equal((await app.request(path, team)).status, 503);
});
