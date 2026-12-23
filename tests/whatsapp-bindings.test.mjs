import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from '../test-support/pg.mjs';
import { WhatsAppBindings } from '../src/whatsapp-bindings.mjs';

const sender = '+' + '1'.repeat(10), other = '+' + '2'.repeat(10), allow = async () => true, deny = async () => false;

test('admin enrollment requires person opt-in; revocation and replacement deny on the next check', async t => {
  const db = await testDb(t), store = new WhatsAppBindings(db, Buffer.alloc(32, 7), () => 42);
  await db.run("INSERT INTO oiksys_users(id,status,created) VALUES ('person-a','active',1),('person-b','active',1)");
  await db.run("INSERT INTO identities VALUES ('person-a','Synthetic A',false),('person-b','Synthetic B',false)");
  assert.deepEqual(await store.status('person-a'), { state: 'none' });
  assert.equal(await store.enroll('person-a', 'admin', sender, deny), null);
  const first = await store.enroll('person-a', 'admin', sender, allow);
  assert.equal(await store.resolve(sender), null);
  assert.equal(await store.check('person-a', first.binding_id, 1), false);
  assert.equal(await store.optIn('person-b', first.binding_id, 1, allow), false);
  assert.equal(await store.optIn('person-a', first.binding_id, 1, allow), false);
  assert.equal(await store.confirm('person-a', 'admin', first.binding_id, 1, deny), false);
  assert.equal(await store.confirm('person-a', 'admin', first.binding_id, 1, allow), true);
  assert.equal(await store.optIn('person-a', first.binding_id, 2, deny), false);
  assert.equal(await store.optIn('person-a', first.binding_id, 2, allow), true);
  const resolved = await store.resolve(sender);
  assert.deepEqual(resolved, { person_id: 'person-a', binding_id: first.binding_id, binding_version: 3 });
  await assert.rejects(store.enroll('person-b', 'admin', sender, allow));
  assert.equal(await store.check('person-a', first.binding_id, 3), true);
  await db.run('DELETE FROM local_membership_mode');
  assert.equal(await store.check('person-a', first.binding_id, 3), false);
  assert.equal(await store.resolve(sender), null);
  await db.run("INSERT INTO local_membership_mode VALUES (1,'0')");
  assert.equal(await store.revoke('person-a', 'person-a', allow), true);
  assert.equal(await store.check('person-a', first.binding_id, 3), false);
  assert.equal(await store.resolve(sender), null);
  const second = await store.enroll('person-a', 'admin', other, allow);
  assert.notEqual(second.binding_id, first.binding_id);
  assert.equal(await store.optIn('person-a', first.binding_id, 1, allow), false);
  assert.equal(await store.revoke('person-a', 'admin', allow, true), true);
  const audit = await db.query('SELECT person_id,actor_id,action FROM whatsapp_binding_audit ORDER BY id');
  assert.deepEqual(audit.map(row => row.action), ['enrolled', 'confirmed', 'opted_in', 'revoked', 'enrolled', 'recovered']);
  assert.ok(!JSON.stringify(audit).includes(sender));
  await assert.rejects(db.run('DELETE FROM whatsapp_binding_audit'));
});

test('deactivation revokes permanently and invalid numbers do not create a binding', async t => {
  const db = await testDb(t), store = new WhatsAppBindings(db, Buffer.alloc(32, 7));
  await db.run("INSERT INTO oiksys_users(id,status,created) VALUES ('person','active',1)");
  await db.run("INSERT INTO identities VALUES ('person','Synthetic',false)");
  await assert.rejects(store.enroll('person', 'admin', 'invalid', allow), /invalid_sender/);
  const binding = await store.enroll('person', 'admin', sender, allow);
  assert.equal(await store.confirm('person', 'admin', binding.binding_id, 1, allow), true);
  assert.equal(await store.optIn('person', binding.binding_id, 2, allow), true);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id='person'");
  await db.run("UPDATE oiksys_users SET status='active' WHERE id='person'");
  assert.equal(await store.check('person', binding.binding_id, 3), false);
  assert.equal(await store.resolve(sender), null);
});

test('service enforces the proxy-verified client matrix and denies revoked bindings on the next call', async t => {
  const { Readable } = await import('node:stream');
  const { createWhatsAppDelegationService } = await import('../src/whatsapp-delegation-service.mjs');
  const db = await testDb(t), person = '11111111-1111-4111-8111-111111111111';
  const store = new WhatsAppBindings(db, Buffer.alloc(32, 8));
  await db.run("INSERT INTO oiksys_users(id,status,created) VALUES ($1,'active',1)", [person]);
  await db.run("INSERT INTO identities VALUES ($1,'Synthetic',false)", [person]);
  const first = await store.enroll(person, 'admin', sender, allow);
  const proxySecret = 'synthetic-proxy-key-' + 's'.repeat(32);
  const service = createWhatsAppDelegationService({ store, proxyKey: async () => proxySecret, clientHeader: 'x-oiksys-service-client' });
  const invoke = async (path, value, client, handler = service, secret = proxySecret) => {
    const req = Readable.from([Buffer.from(JSON.stringify(value))]);
    Object.assign(req, { url: '/internal/agent-delegation/v1/' + path, method: 'POST', headers: { 'content-type': 'application/json', 'x-oiksys-service-client': client, 'x-oiksys-delegation-proxy-key': secret } });
    const res = { writeHead(status, headers) { this.status = status; this.headers = headers; return this; }, end(body) { this.body = JSON.parse(body); } };
    await handler(req, res); return res;
  };
  assert.equal((await invoke('resolve', { sender }, 'bridge', service, '')).status, 403);
  assert.equal((await invoke('resolve', { sender }, 'bridge', service, 'wrong')).status, 403);
  const forged = Readable.from([Buffer.from('{}')]);
  const forgedHeaders = { 'content-type': 'application/json', 'x-oiksys-delegation-proxy-key': 'wrong' };
  Object.defineProperty(forgedHeaders, 'x-oiksys-service-client', { get() { throw Error('client identity read before proxy authentication'); } });
  Object.assign(forged, { url: '/internal/agent-delegation/v1/resolve', method: 'POST', headers: forgedHeaders });
  const denied = { writeHead(status) { this.status = status; return this; }, end() {} };
  await service(forged, denied); assert.equal(denied.status, 403);

  assert.equal((await invoke('resolve', { sender }, 'bridge')).status, 403);
  assert.equal(await store.confirm(person, 'admin', first.binding_id, 1, allow), true);
  assert.equal(await store.optIn(person, first.binding_id, 2, allow), true);
  const resolved = await invoke('resolve', { sender }, 'bridge');
  assert.equal(resolved.status, 200); assert.equal(resolved.headers['cache-control'], 'no-store');
  assert.equal((await invoke('resolve', { sender }, 'mcp')).status, 403);
  assert.equal((await invoke('resolve', { sender }, '')).status, 403);
  assert.equal((await invoke('check', resolved.body, 'bridge')).status, 200);
  assert.equal((await invoke('check', resolved.body, 'mcp')).status, 200);
  assert.equal((await invoke('check', resolved.body, 'other')).status, 403);
  await store.revoke(person, person, allow);
  assert.equal((await invoke('check', resolved.body, 'mcp')).status, 403);
  const closed = createWhatsAppDelegationService({ store: null, proxyKey: async () => proxySecret, clientHeader: 'x-oiksys-service-client' });
  assert.equal((await invoke('resolve', { sender }, 'bridge', closed, '')).status, 403);
  assert.equal((await invoke('resolve', { sender }, 'bridge', closed, 'wrong')).status, 403);
  assert.equal((await invoke('resolve', { sender }, 'bridge', closed)).status, 404);
});

test('delegation service works through pinned TLS and rejects an untrusted certificate', async t => {
  const https = await import('node:https');
  const { execFileSync } = await import('node:child_process');
  const { readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { once } = await import('node:events');
  const { tempDir } = await import('../test-support/tmp.mjs');
  const { createWhatsAppDelegationService } = await import('../src/whatsapp-delegation-service.mjs');
  const dir = await tempDir(t, 'synthetic-tls-'), keyPath = join(dir, 'key.pem'), certPath = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath,
    '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
  const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
  const proxySecret = 'synthetic-proxy-key-' + 's'.repeat(32);
  const service = createWhatsAppDelegationService({ store: { resolve: async () => null }, proxyKey: async () => proxySecret, clientHeader: 'x-oiksys-service-client' });
  const server = https.createServer({ key, cert, ca: cert, requestCert: true, rejectUnauthorized: true }, (req, res) => {
    delete req.headers['x-oiksys-service-client'];
    if (req.client.authorized) { req.headers['x-oiksys-service-client'] = 'bridge'; req.headers['x-oiksys-delegation-proxy-key'] = proxySecret; }
    void service(req, res);
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const request = (ca, clientCert = false) => new Promise((resolve, reject) => {
    const req = https.request({ hostname: 'localhost', servername: 'localhost', port: server.address().port, method: 'POST', path: '/internal/agent-delegation/v1/resolve',
      ca, ...(clientCert ? { cert, key } : {}), headers: { 'content-type': 'application/json', 'x-oiksys-service-client': 'bridge' } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end(JSON.stringify({ sender }));
  });
  await assert.rejects(request(undefined));
  await assert.rejects(request(cert));
  assert.equal(await request(cert, true), 403);
});

test('the binding flag is off by default and requires a dedicated private key file', async () => {
  const { loadWhatsAppBindingConfig } = await import('../src/config.mjs');
  assert.equal(await loadWhatsAppBindingConfig({}), null);
  await assert.rejects(loadWhatsAppBindingConfig({ OIKSYS_BFF_WHATSAPP_BINDING: 'yes' }));
  await assert.rejects(loadWhatsAppBindingConfig({ OIKSYS_BFF_WHATSAPP_BINDING: '1' }));
});
