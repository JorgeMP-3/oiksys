// Defensive checks of the edges of the BFF: synthetic credentials, no external services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { OAuthClient, ISSUER, INTERNAL_ORIGIN } from '../src/oauth-client.mjs';
import { SessionStore } from '../src/session-store.mjs';
import { testDb } from '../test-support/pg.mjs';

test('the client of Plane\'s API refuses a foreign scope, resource paths and redirects', async () => {
  const scope = 'nexo';
  const otherScope = 'nexo.issues.identity';
  const calls = [];
  let response = () => Response.json({ token_type: 'Bearer', scope: otherScope, expires_in: 3600,
    access_token: 'synthetic-access', refresh_token: 'synthetic-refresh' });
  const client = new OAuthClient({ secret: 'synthetic-secret-for-a1-only-000000',
    fetchImpl: async (url, init) => { calls.push({url, init}); return response(); } });
  await assert.rejects(client.exchange('dummy-code', 'dummy-verifier'), {code:'invalid_token_response'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, INTERNAL_ORIGIN + '/oauth/token');
  const form = new URLSearchParams(calls[0].init.body);
  assert.equal(form.get('resource'), ISSUER + '/nexo');
  assert.equal(form.get('redirect_uri'), 'https://oiksys.example/auth/callback');
  for (const path of ['https://foreign.example.test/oauth/token', '//foreign.example.test/oauth/token',
    '/nexo/me#fragment', '/nexo/issues/me']) {
    await assert.rejects(client.request(path), {status:502});
  }
  assert.equal(calls.length, 1, 'rejected destinations never reach the transport');
  response = () => new Response(null, {status:302,headers:{location:'https://foreign.example.test/'}});
  await assert.rejects(client.request('/oauth/revoke', {form:{token:'synthetic'}}), {status:503});
  assert.equal(calls.length, 2); assert.equal(calls[1].init.redirect, 'error');
  response = () => Response.json({ token_type:'Bearer', scope, expires_in:3600,
    access_token:'synthetic-new', refresh_token:'synthetic-old' });
  await assert.rejects(client.refresh({scope,refresh_token:'synthetic-old'}), {code:'invalid_token_response'});
});

test('encrypted sessions cannot be swapped between IDs or opened with another app key', async t => {
  const db = await testDb(t), key = randomBytes(32);
  const store = new SessionStore({db,key});
  const other = new SessionStore({db,key:randomBytes(32)});
  const tokens = {access_token:'synthetic-private-access',refresh_token:'synthetic-private-refresh'};
  const a = await store.create(tokens), b = await store.create(tokens);
  const [row] = await db.query('SELECT tokens FROM sessions WHERE id=$1',[a.id]);
  await db.run('UPDATE sessions SET tokens=$1 WHERE id=$2',[row.tokens,b.id]);
  assert.equal(await store.get(b.cookie),null);
  assert.deepEqual((await store.get(a.cookie)).tokens,tokens);
  const flow = store.signFlow({state:'synthetic-state',verifier:'synthetic-verifier',expires:Date.now()+300000});
  assert.equal(other.readFlow(flow),null);
  const encrypted = store.encrypt(tokens,a.id);
  assert.throws(() => other.decrypt(encrypted,a.id));
  assert.ok(!row.tokens.includes(tokens.access_token) && !row.tokens.includes(tokens.refresh_token));
});
