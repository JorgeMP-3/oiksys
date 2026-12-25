import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createPeerCheck, loadIdentityConfig } from '../src/identity/config.mjs';

test('unconfigured identity ignores key and peer settings without opening a key file', async () => {
  for (const modules of [undefined, '', '  ', '{}']) {
    assert.equal(await loadIdentityConfig({ OIKSYS_IDENTITY_MODULES: modules,
      OIKSYS_IDENTITY_KEY_FILE: '/does/not/exist', OIKSYS_IDENTITY_PEERS: 'invalid' }), undefined);
  }
});

test('identity rejects shared peers across purposes after IPv4/IPv6 normalization, before opening the key', async () => {
  const peers = { proxy: ['127.0.0.1'], anuncios: ['127.0.0.2'], tableros: ['::1'] };
  const cases = [
    { ...peers, anuncios: ['127.0.0.1'] },
    { ...peers, tableros: ['127.0.0.2'] },
    { ...peers, anuncios: ['::ffff:127.0.0.1'] },
    { ...peers, anuncios: ['0:0:0:0:0:0:0:1'] },
    { ...peers, anuncios: ['2001:db8::abcd'], tableros: ['2001:0db8:0:0:0:0:0:ABCD'] },
    { ...peers, proxy: ['proxy'], anuncios: ['proxy'] },                     // The names too
  ];
  for (const overlap of cases) {
    await assert.rejects(loadIdentityConfig({
      OIKSYS_IDENTITY_MODULES: JSON.stringify({ anuncios: ['team'], tableros: ['team'] }),
      OIKSYS_IDENTITY_PEERS: JSON.stringify(overlap), OIKSYS_IDENTITY_KEY_FILE: '/does/not/exist',
    }), { message: 'invalid_identity_peers' }, JSON.stringify(overlap));
  }
});

test('configured identity requires explicit peers for every purpose and signs only allowed modules', async t => {
  const cache = process.env.OIKSYS_TEST_CACHE ?? join(homedir(), '.cache'); await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, 'p1-config-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'key.pem');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  await writeFile(file, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  const peers = { proxy: ['127.0.0.1'], anuncios: ['127.0.0.2'], tableros: ['::1'] };
  const env = { OIKSYS_IDENTITY_MODULES: JSON.stringify({ anuncios: ['team'], tableros: ['team'] }), OIKSYS_IDENTITY_KID: 'synthetic',
    OIKSYS_IDENTITY_KEY_FILE: file, OIKSYS_IDENTITY_PEERS: JSON.stringify(peers) };
  const config = await loadIdentityConfig(env);
  assert.deepEqual(config.signer.modules, ['anuncios', 'tableros']);
  const request = address => ({ socket: { remoteAddress: address } });
  assert.equal(await config.isInternalRequest(request('::ffff:127.0.0.1'), 'proxy'), true);
  assert.equal(await config.isInternalRequest(request('127.0.0.1'), 'anuncios'), false);
  assert.equal(await config.isInternalRequest(request('127.0.0.2'), 'anuncios'), true);
  assert.equal(await config.isInternalRequest(request('0:0:0:0:0:0:0:1'), 'tableros'), true);
  assert.equal(await config.isInternalRequest(request('127.0.0.9'), 'proxy'), false);
  assert.equal(await config.isInternalRequest({ socket: { remoteAddress: '127.0.0.9' },
    headers: { 'x-forwarded-for': '127.0.0.1' } }, 'proxy'), false);
  assert.equal(await config.isInternalRequest(request('127.0.0.1'), 'other'), false);
  for (const legacy of [false, true]) {
    const messages = [];
    const stale = await loadIdentityConfig({ ...env,
      OIKSYS_IDENTITY_MODULES: JSON.stringify({ ...JSON.parse(env.OIKSYS_IDENTITY_MODULES), ...(legacy && { cita: ['team'] }) }),
      OIKSYS_IDENTITY_PEERS: JSON.stringify({ ...peers, cita: ['127.0.0.3'] }),
    }, message => messages.push(message));
    assert.deepEqual(stale.signer.modules, ['anuncios', 'tableros']);
    assert.equal(stale.signer.allowsMember('cita', 'team'), false);
    assert.equal(await stale.isInternalRequest(request('127.0.0.3'), 'cita'), false);
    assert.ok(messages.some(message => message.includes('OIKSYS_IDENTITY_PEERS') && message.includes('cita')));
    assert.equal(messages.some(message => message.includes('OIKSYS_IDENTITY_MODULES')), legacy);
  }
  const redundant = await loadIdentityConfig({ ...env, OIKSYS_IDENTITY_PEERS: JSON.stringify({
    ...peers, proxy: ['127.0.0.1', '::ffff:127.0.0.1'],
  }) });
  assert.equal(await redundant.isInternalRequest(request('127.0.0.1'), 'proxy'), true);
  for (const invalid of [{}, { ...peers, proxy: ['0.0.0.0'] }, { ...peers, proxy: ['127.0.0.0/8'] },
    { ...peers, anuncios: [] }, { ...peers, equipo: ['127.0.0.3'] }, { ...peers, anuncios: ['Anuncios A'] }, { ...peers, anuncios: ['http://anuncios-a'] }]) {
    await assert.rejects(loadIdentityConfig({ ...env, OIKSYS_IDENTITY_PEERS: JSON.stringify(invalid) }));
  }
  await assert.rejects(loadIdentityConfig({ ...env, OIKSYS_IDENTITY_MODULES: 'anuncios,,tableros' }));
  await assert.rejects(loadIdentityConfig({ ...env, OIKSYS_IDENTITY_MODULES: JSON.stringify({ anuncios: [], tableros: ['team'] }) }));
  await assert.rejects(loadIdentityConfig({ ...env, OIKSYS_IDENTITY_KEY_FILE: undefined }));
});

// The modules call /me through the internal listener of the proxy, which puts X-Oiksys-Peer.
const req = (socket, peer) => ({ socket: { remoteAddress: socket }, headers: peer === undefined ? {} : { 'x-oiksys-peer': peer } });
const dns = table => async name => { if (!table[name]) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return table[name].map(address => ({ address })); };

test('X-Oiksys-Peer only counts if the socket is the configured proxy; if not, the socket decides', async () => {
  const check = createPeerCheck(new Map([['proxy', ['10.0.0.2']], ['anuncios', ['10.0.0.5']]]));
  assert.equal(await check(req('10.0.0.2', '10.0.0.5'), 'anuncios'), true, 'the proxy says who it comes from');
  assert.equal(await check(req('10.0.0.2'), 'anuncios'), false, 'without the header, the proxy is not the module');
  assert.equal(await check(req('10.0.0.2', '10.0.0.9'), 'anuncios'), false);
  assert.equal(await check(req('10.0.0.9', '10.0.0.5'), 'anuncios'), false, 'another peer cannot claim to be the module');
  assert.equal(await check(req('10.0.0.5', '10.0.0.9'), 'anuncios'), true, 'direct call: header ignored, the socket decides');
  assert.equal(await check(req('10.0.0.2', 'no-es-ip'), 'anuncios'), false);
  assert.equal(await check(req('10.0.0.2', '10.0.0.5'), 'proxy'), true);
  assert.equal(await check(req('10.0.0.5', '10.0.0.2'), 'proxy'), false, 'for verify the header never counts');
});

test('container names through Docker\'s DNS with a short cache, and closed failure with 503', async () => {
  let clock = 0, calls = 0;
  const table = { proxy: ['10.0.0.2'], 'anuncios-a': ['10.0.0.5'] };
  const resolve = async name => { calls++; return dns(table)(name); };
  const check = createPeerCheck(new Map([['proxy', ['proxy']], ['anuncios', ['anuncios-a', 'anuncios-b']]]), { resolve, now: () => clock });
  assert.equal(await check(req('10.0.0.2', '10.0.0.5'), 'anuncios'), true, 'the stopped slot (anuncios-b) does not stop the active one');
  const before = calls;
  assert.equal(await check(req('10.0.0.2', '10.0.0.5'), 'anuncios'), true);
  assert.equal(calls, before, 'within the time limit it does not ask the DNS again');
  // Change of slot: anuncios-a stops and anuncios-b starts with another IP.
  table['anuncios-b'] = ['10.0.0.6']; delete table['anuncios-a']; clock += 6_000;
  assert.equal(await check(req('10.0.0.2', '10.0.0.6'), 'anuncios'), true, 'after the cache, the new slot is seen');
  await assert.rejects(check(req('10.0.0.2', '10.0.0.5'), 'anuncios'), error => error.status === 503, 'old IP: it does not match and a name does not resolve → 503, it never allows');
  delete table.proxy; clock += 6_000;
  await assert.rejects(check(req('10.0.0.2', '10.0.0.6'), 'anuncios'), error => error.status === 503, 'without resolving the proxy the header is not believed');
  delete table['anuncios-b']; table.proxy = ['10.0.0.2']; clock += 6_000;
  await assert.rejects(check(req('10.0.0.2', '10.0.0.6'), 'anuncios'), error => error.status === 503, 'no name resolves → 503');
  table['anuncios-a'] = ['10.0.0.5']; table['anuncios-b'] = ['10.0.0.6']; clock += 6_000;
  assert.equal(await check(req('10.0.0.2', '10.0.0.9'), 'anuncios'), false, 'everything resolves and it does not match → denied without a 503');
});


test('CRM: the default signer only admits members of the team', async () => {
  const { IDENTITY_MODULES, createIdentitySigner } = await import('../src/identity/jwt.mjs');
  const { generateKeyPairSync } = await import('node:crypto');
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, kid: 'crm-test' });
  assert.deepEqual(IDENTITY_MODULES.crm, ['team']);
  assert.equal(signer.allowsMember('crm', 'team'), true);
  assert.equal(signer.allowsMember('crm', 'client'), false);
});

test('Incidencias: the default signer admits issues only for the team', async () => {
  const { IDENTITY_MODULES, createIdentitySigner } = await import('../src/identity/jwt.mjs');
  const { generateKeyPairSync } = await import('node:crypto');
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, kid: 'issues-test' });
  assert.deepEqual(IDENTITY_MODULES.issues, ['team']);
  assert.ok(signer.modules.includes('issues'));
  assert.equal(signer.allowsMember('issues', 'team'), true);
  assert.equal(signer.allowsMember('issues', 'client'), false);
});
