import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter, scopeKey, verifyIdentity, dailyRetention } from '../servidor/index.mjs';
import { crearFirmante, ISS } from '../simulador/identidad.mjs';

const toolId = '00000000-0000-4000-8000-000000000001';
const person = { id: '00000000-0000-4000-8000-000000000002', member_type: 'team', authorization_version: 'test' };

test('identity is bound to the tool and rejects expired and guest identities', () => {
  const signer = crearFirmante({ ahora: () => 1000 });
  const identity = { jwk: signer.jwks.keys[0], issuer: ISS, toolId, now: 1000 * 1000 };
  const token = signer.firmar(person, `herramienta:${toolId}`);
  assert.equal(verifyIdentity(token, identity).sub, person.id);
  assert.throws(() => verifyIdentity(token, { ...identity, toolId: '00000000-0000-4000-8000-000000000003' }));
  assert.throws(() => verifyIdentity(token, { ...identity, now: 1015 * 1000 }));
  assert.throws(() => verifyIdentity(signer.firmar({ ...person, member_type: 'client' }, `herramienta:${toolId}`), identity));
  const parts = token.split('.');
  parts[0] = Buffer.from(JSON.stringify({ alg: 'none', typ: 'oiksys.identity.v1+jwt', kid: identity.jwk.kid })).toString('base64url');
  assert.throws(() => verifyIdentity(parts.join('.'), identity));
});

test('scope keys prevent access to clients outside the snapshot', () => {
  const id = `cl_${'0'.repeat(26)}`;
  assert.equal(scopeKey('persona', { sub: person.id }), person.id);
  assert.equal(scopeKey('herramienta', { sub: person.id }), 'shared');
  assert.equal(scopeKey('cliente', {}, id, [id]), id);
  assert.throws(() => scopeKey('cliente', {}, id, []), (e) => e.status === 404);
});

test('router exposes only health without an identity', async () => {
  const signer = crearFirmante();
  const server = createRouter({ name: 'notas', identity: { jwk: signer.jwks.keys[0], issuer: ISS, toolId }, handle: async () => ({ body: { ok: true } }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/api/m/notas/salud`)).status, 200);
    assert.equal((await fetch(`${base}/api/m/notas/notas`)).status, 401);
    assert.equal((await fetch(`${base}/api/m/otro/salud`)).status, 404);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('retention helper runs and can be stopped', async () => {
  let runs = 0;
  const job = dailyRetention(() => { runs++; });
  await job.run();
  job.stop();
  assert.equal(runs, 1);
});
