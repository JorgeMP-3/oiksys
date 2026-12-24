import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personCache } from '../src/person-cache.mjs';

const url = path => new URL(path, 'http://localhost');
const request = (overrides = {}) => ({ method: 'GET', url: url('/api/sections/notices?b=2&a=1'), person: 'A', session: 'S1', role: 'team', guest: false, version: [1, 1, 1], headers: () => ({}), ...overrides });

test('cache hits return independent nested bodies', async () => {
  const cache = personCache({ ttl: 100 });
  const read = () => cache.read(request(), async () => ({ status: 200, body: { nested: { value: 'original' } } }));
  await read();
  const hit = await read();
  assert.equal(hit.cache, 'hit');
  hit.body.nested.value = 'modified';
  const next = await read();
  assert.equal(next.cache, 'hit');
  assert.equal(next.body.nested.value, 'original');
});

test('person, session, role, guest, versions and normalized query isolate entries', async () => {
  const cache = personCache({ ttl: 100 }), a = request();
  let calls = 0;
  const read = req => cache.read(req, async () => ({ status: 200, body: { owner: req.person, session: req.session, call: ++calls } }));
  assert.equal((await read(a)).cache, 'miss');
  assert.equal((await read(request({ url: url('/api/sections/notices?a=1&b=2') }))).cache, 'hit');
  const b = await read(request({ person: 'B' })); assert.equal(b.body.owner, 'B'); assert.equal(b.cache, 'miss');
  const s = await read(request({ session: 'S2' })); assert.equal(s.body.session, 'S2'); assert.equal(s.cache, 'miss');
  for (const variation of [{ role: 'client' }, { guest: true }, { version: [2, 1, 1] }, { version: [1, 2, 1] }, { version: [1, 1, 2] }])
    assert.equal((await read(request(variation))).cache, 'miss');
});

test('expiry, bounded oldest eviction and session end', async () => {
  let clock = 0, calls = 0;
  const cache = personCache({ ttl: 10, now: () => clock, limit: 2 });
  const read = req => cache.read(req, async () => ({ status: 200, body: { call: ++calls } }));
  const a = request(), b = request({ session: 'S2' }), c = request({ session: 'S3' });
  await read(a); await read(b); await read(c);
  assert.equal((await read(a)).cache, 'miss');
  cache.dropSession('S1'); assert.equal((await read(a)).cache, 'miss');
  clock = 10; assert.equal((await read(a)).cache, 'miss');
});

test('writes invalidate all entries and cannot race an in-flight read', async () => {
  const cache = personCache({ ttl: 100 }), a = request();
  let calls = 0, release;
  const load = async () => ({ status: 200, body: { call: ++calls } });
  for (const write of ['permissions', 'roles', 'assignments', 'membership', 'registry', 'settings']) {
    await cache.read(a, load); cache.beginWrite(); cache.endWrite();
    assert.equal((await cache.read(a, load)).cache, 'miss', write);
  }
  cache.beginWrite(); cache.endWrite();
  const pending = cache.read(a, () => new Promise(resolve => { release = resolve; }));
  cache.beginWrite(); cache.endWrite(); release({ status: 200, body: {} }); await pending;
  assert.equal((await cache.read(a, load)).cache, 'miss');
  cache.beginWrite(); assert.equal((await cache.read(a, load)).cache, 'miss'); cache.endWrite();
});

test('disabled, errors, unsafe responses and other routes are never stored', async () => {
  for (const [ttl, overrides, result] of [
    [0, {}, { status: 200, body: { x: 1 } }], [10, {}, { status: 403, body: {} }], [10, {}, { status: 503, body: {} }],
    [10, { method: 'POST' }, { status: 200, body: {} }], [10, { url: url('/auth/session') }, { status: 200, body: {} }],
    [10, { headers: () => ({ 'set-cookie': 'x' }) }, { status: 200, body: {} }], [10, {}, { status: 200, body: { nested: { csrf_token: 'x' } } }]
  ]) {
    const cache = personCache({ ttl }); let calls = 0;
    const read = () => cache.read(request(overrides), async () => { calls++; return result; });
    const first = await read(), second = await read(); assert.equal(calls, 2);
    if (!ttl) { assert.strictEqual(first, result); assert.strictEqual(second, result); }
  }
});


test('per-route TTL enables only the chosen sources', async () => {
  const cache = personCache({ ttl: { '/api/sections/notifications': 10 } });
  let calls = 0;
  const read = path => cache.read(request({ url: url(path) }), async () => ({ status: 200, body: { call: ++calls } }));
  await read('/api/sections/notices'); await read('/api/sections/notices');
  assert.equal(calls, 2);
  await read('/api/sections/notifications'); assert.equal((await read('/api/sections/notifications')).cache, 'hit');
  assert.equal(calls, 3);
});
