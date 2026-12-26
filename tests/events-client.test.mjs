import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ClientRegistry } from '../src/clients.mjs';
import { available, migrate, MigrationHistoryError, ready, schemaVersion } from '../src/db.mjs';
import { emitClientEvent, readOutbox, pruneOutbox } from '../src/events-outbox.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from '../test-support/tmp.mjs';

const actor = '00000000-0000-4000-8000-000000000001', project = '11111111-1111-4111-8111-111111111111';
const yes = async () => true;

// Transaction IDs and snapshot xmin are cluster-wide, even across test databases.
// Another suite can temporarily keep committed rows beyond the stable output horizon.
async function waitForStableOutput(db) {
  if (!process.env.OIKSYS_TEST_PG_URL) return;
  const deadline = Date.now() + 60000;
  while (true) {
    const [row] = await db.query(`SELECT COALESCE(bool_and(txid < pg_snapshot_xmin(pg_current_snapshot())), true) AS stable
      FROM eventos_salida`);
    if (row.stable) return;
    if (Date.now() >= deadline) throw new Error('Timed out waiting for the Postgres snapshot horizon');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
test('sending off and events of versions with an ordered snapshot and actions', async t => {
  const db = await testDb(t), queries = [];
  const observed = { ...db, tx: fn => db.tx(tx => fn({ ...tx, query: (sql, p) => { queries.push(sql); return tx.query(sql,p); }, run: (sql,p) => { queries.push(sql); return tx.run(sql,p); } })) };
  const off = new ClientRegistry(observed, () => 1761900000000);
  const old = await off.create(actor, {name: 'Antes'}, yes);
  assert.equal((await db.query('SELECT * FROM eventos_salida')).length, 0);
  assert.ok(queries.every(sql => !sql.includes('eventos_salida')));
  const registry = new ClientRegistry(db, () => 1761900000001, true);
  const client = await registry.create(actor, {name: 'Secreto', plane_project_id: project}, yes);
  await registry.update(actor, client.id, {version: 1, name: 'Otro', state: 'archived', plane_project_id: null}, yes);
  await registry.seed([{name: 'Sembrado', plane_project_id: '22222222-2222-4222-8222-222222222222'}], {apply:true});
  const rows = (await db.query('SELECT sobre FROM eventos_salida ORDER BY seq')).map(r => r.sobre);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].datos, {acciones: ['client_created','plane_linked'], estado:'active', link_version:1, proyecto_plane:project});
  assert.deepEqual(rows[1].datos, {acciones: ['client_renamed','client_archived','plane_unlinked'], estado:'archived', link_version:null, proyecto_plane:null});
  assert.equal(rows[0].entidad.id, client.id); assert.equal(rows[0].entidad.cliente, client.id);
  assert.deepEqual(rows.map(r => r.secuencia), [1,2,1]);
  assert.deepEqual(rows[2].actor, {tipo:'desconocido', id:null, via:'servicio'});
  assert.doesNotMatch(JSON.stringify(rows), /Secreto|Otro/);
  const validation = spawnSync('python3', ['-c', "import json,sys; sys.path.insert(0,'modulos/eventos'); from eventos.sobre import validar; [validar(x) for x in json.load(sys.stdin)]"], {input:JSON.stringify(rows),encoding:'utf8'});
  assert.equal(validation.status, 0, validation.stderr);
  const probe = spawnSync('python3', ['-c', 'import jsonschema'], {encoding:'utf8'});
  assert.ifError(probe.error);
  await t.test('emitted events match the published JSON Schema 2020-12', {skip: probe.status !== 0 && 'Python jsonschema package is not available'}, () => {
    const schema = spawnSync('python3', ['-c', `
import json, sys
from jsonschema import Draft202012Validator, FormatChecker
doc = json.load(open('openapi/bff.v1.json'))
schema = doc['webhooks']['oiksys.cliente.cambiado']['post']['requestBody']['content']['application/json']['schema']
Draft202012Validator.check_schema(schema)
validator = Draft202012Validator(schema, format_checker=FormatChecker())
for event in json.load(sys.stdin): validator.validate(event)
`], {input:JSON.stringify(rows), encoding:'utf8'});
    assert.equal(schema.status, 0, schema.stderr);
  });
  await waitForStableOutput(db);
  const first = await readOutbox(db, null, 1), second = await readOutbox(db, first.cursor, 1);
  assert.equal(first.horizon.blocked_count, 0);
  assert.equal(first.horizon.blocked_age_s, 0);
  assert.equal(first.hay_mas, true); assert.deepEqual(first.eventos, [rows[0]]); assert.deepEqual(second.eventos, [rows[1]]);
  assert.ok(old.id !== client.id);
});

test('one event per page across transaction IDs 9 and 10, including the pruning cursor', async t => {
  const db = await testDb(t);
  await db.query(`INSERT INTO eventos_salida (id,tipo,version_tipo,entidad_id,secuencia,sobre,txid,creado_en)
    SELECT 'event' || n, 'test', 1, 'client', n, jsonb_build_object('n', n), n::text::xid8, now() - interval '31 days'
    FROM generate_series(9, 10) AS n`);
  const first = await readOutbox(db, null, 1);
  assert.deepEqual(first.eventos, [{ n: 9 }]);
  assert.equal(first.hay_mas, true);
  const second = await readOutbox(db, first.cursor, 1);
  assert.deepEqual(second.eventos, [{ n: 10 }]);
  assert.equal(second.hay_mas, false);

  await pruneOutbox(db);
  await assert.rejects(readOutbox(db, first.cursor, 1), /cursor_expired/);
  const after = await readOutbox(db, null, 1);
  assert.equal(after.cursor, second.cursor);
  assert.deepEqual(after.eventos, []);
});

test('migration 34 checks a legacy restore before trusting the cluster and preserves the pruning cursor', async t => {
  const db = await testDb(t, {empty: true});
  const directory = pathToFileURL(await tempDir(t, 'before-outbox-marker-') + '/');
  for (const {version, name} of await available()) {
    if (version < 34) await copyFile(new URL('../src/migrations/' + name, import.meta.url), new URL(name, directory));
  }
  await migrate(db, directory);
  // A logical dump from a busier cluster can be ahead in either table, even after a full prune.
  await db.query(`INSERT INTO eventos_salida (id,tipo,version_tipo,entidad_id,secuencia,sobre,txid)
    VALUES ('old','test',1,'client',1,'{}','18446744073709551615')`);
  await assert.rejects(migrate(db), MigrationHistoryError);
  assert.equal(await schemaVersion(db), 33);
  await db.query('INSERT INTO eventos_salida_poda (txid,seq) SELECT txid,seq FROM eventos_salida');
  await db.query('DELETE FROM eventos_salida');
  await assert.rejects(migrate(db), MigrationHistoryError);
  assert.equal(await schemaVersion(db), 33);

  await db.query("UPDATE eventos_salida_poda SET txid='9'");
  await migrate(db);
  const cursor = Buffer.from('9.1').toString('base64url');
  assert.equal((await readOutbox(db, null, 1)).cursor, cursor);
  await db.tx(async tx => {
    for (const version of [1, 2]) {
      await emitClientEvent(tx, {id: 'cl_00000000000000000000000001', version, state: 'active'}, [], actor, Date.now());
    }
  });
  await waitForStableOutput(db);
  const first = await readOutbox(db, cursor, 1), second = await readOutbox(db, first.cursor, 1);
  assert.deepEqual([...first.eventos, ...second.eventos].map(e => e.secuencia), [1, 2]);
  assert.deepEqual((await readOutbox(db, second.cursor, 1)).eventos, []);
});

test('a cursor ahead of a physical restore expires instead of hiding new events', async t => {
  const db = await testDb(t), registry = new ClientRegistry(db, Date.now, true);
  const backup = await readOutbox(db, null, 1);
  const client = await registry.create(actor, {name: 'After restore'}, yes);
  await waitForStableOutput(db);
  await db.tx(async tx => {
    // Keep the boundary fixed even if another test allocates transaction IDs.
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const [{upper}] = await tx.query('SELECT pg_snapshot_xmax(pg_current_snapshot())::text AS upper');
    const newer = Buffer.from(`${upper}.6`).toString('base64url');
    await assert.rejects(readOutbox(tx, newer, 1), /cursor_expired/);
  });
  const page = await readOutbox(db, backup.cursor, 1);
  assert.deepEqual(page.eventos.map(e => e.entidad.id), [client.id]);
  assert.deepEqual((await readOutbox(db, page.cursor, 1)).eventos, []);
});

test('a foreign cluster cannot restore the checkpoint or run the outbox after ignoring a failed COPY', async t => {
  const db = await testDb(t), registry = new ClientRegistry(db, Date.now, true);
  await registry.create(actor, {name: 'Before'}, yes);
  await waitForStableOutput(db);
  const {cursor} = await readOutbox(db, null, 1);
  await db.query("UPDATE eventos_salida SET creado_en = now() - interval '31 days'");
  await db.query('DELETE FROM eventos_salida_poda');
  await assert.rejects(db.query(`INSERT INTO eventos_salida_poda (txid,seq,cluster_id)
    VALUES ('0',0,(pg_control_system()).system_identifier # 1)`), /outbox_requires_physical_backup/);
  assert.equal(await ready(db), false);
  await assert.rejects(migrate(db), /copia física.*pg_dump/);
  await assert.rejects(readOutbox(db, cursor, 1), MigrationHistoryError);
  await assert.rejects(registry.create(actor, {name: 'After'}, yes), MigrationHistoryError);
  assert.equal((await registry.list()).clients.length, 1);
  await assert.rejects(pruneOutbox(db), MigrationHistoryError);
  assert.equal((await db.query('SELECT id FROM eventos_salida')).length, 1);
});

test('stable rows: an earlier transaction confirmed late is not lost', {skip: !process.env.OIKSYS_TEST_PG_URL && 'requires independent PostgreSQL connections'}, async t => {
  const db = await testDb(t);
  const start = await readOutbox(db, null, 10);
  let release, ready, failed;
  const opened = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
  const proceed = new Promise(resolve => { release = resolve; });
  const clientOf = id => ({id, version:1, state:'active', plane:null});
  let slowPid, slowSeq;
  const slow = db.tx(async tx => {
    slowPid = (await tx.query('SELECT pg_backend_pid() AS pid'))[0].pid;
    await emitClientEvent(tx, clientOf('cl_00000000000000000000000001'), ['client_created'], actor, Date.now());
    slowSeq = (await tx.query('SELECT seq FROM eventos_salida'))[0].seq;
    ready();
    await proceed;
  });
  slow.catch(failed);
  try {
    await opened;
    await db.tx(async tx => {
      const fastPid = (await tx.query('SELECT pg_backend_pid() AS pid'))[0].pid;
      assert.notEqual(fastPid, slowPid);
      await emitClientEvent(tx, clientOf('cl_00000000000000000000000002'), ['client_created'], actor, Date.now());
      assert.ok((await tx.query('SELECT seq FROM eventos_salida'))[0].seq > slowSeq);
    });
    const first = await readOutbox(db, start.cursor, 10);
    assert.deepEqual(first.eventos, []);
    assert.equal(first.cursor, start.cursor);
  } finally { release(); await slow; }
  await waitForStableOutput(db);
  const second = await readOutbox(db, start.cursor, 1);
  assert.deepEqual(second.eventos.map(e => e.entidad.id), ['cl_00000000000000000000000001']);
  assert.equal(second.hay_mas, true);
  const third = await readOutbox(db, second.cursor, 1);
  assert.deepEqual(third.eventos.map(e => e.entidad.id), ['cl_00000000000000000000000002']);
  assert.deepEqual((await readOutbox(db, third.cursor, 10)).eventos, []);
});

test('a transaction in another database delays the stable output horizon', {skip: !process.env.OIKSYS_TEST_PG_URL && 'requires real Postgres'}, async t => {
  const other = await testDb(t), db = await testDb(t);
  let release, ready, failed;
  const started = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
  const resume = new Promise(resolve => { release = resolve; });
  const blocker = other.tx(async tx => {
    await tx.query('SELECT pg_current_xact_id()');
    ready();
    await resume;
  });
  blocker.catch(failed);
  let client;
  try {
    await started;
    client = await new ClientRegistry(db, () => Date.now(), true).create(actor, {name: 'A'}, yes);
    await db.query("UPDATE eventos_salida SET creado_en = now() - interval '24 days'");
    const stalled = await readOutbox(db, null, 10);
    assert.deepEqual(stalled.eventos, []);
    assert.equal(stalled.horizon.blocked_count, 1);
    assert.ok(stalled.horizon.blocked_age_s >= 24 * 86400);
    assert.ok(stalled.horizon.oldest_unread_age_s >= 24 * 86400);
  } finally { release(); await blocker; }
  await waitForStableOutput(db);
  assert.deepEqual((await readOutbox(db, null, 10)).eventos.map(e => e.entidad.id), [client.id]);
});

test('horizon diagnostics stay bounded with a large blocked backlog', {skip: !process.env.OIKSYS_TEST_PG_URL && 'requires real Postgres'}, async t => {
  const other = await testDb(t), db = await testDb(t);
  let release, ready, failed;
  const started = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
  const resume = new Promise(resolve => { release = resolve; });
  const blocker = other.tx(async tx => { await tx.query('SELECT pg_current_xact_id()'); ready(); await resume; });
  blocker.catch(failed);
  try {
    await started;
    await db.query(`INSERT INTO eventos_salida (id,tipo,version_tipo,entidad_id,secuencia,sobre,creado_en)
      SELECT 'bulk-' || n, 'bulk', 1, 'entity-' || n, n, '{}'::jsonb,
        CASE WHEN n = 100000 THEN now() - interval '24 days' ELSE now() - interval '2 minutes' END
      FROM generate_series(1,100000) AS n`);
    await db.query('ANALYZE eventos_salida');
    let diagnostic;
    const observed = {...db, tx: fn => db.tx(tx => fn({...tx, query: (sql, args) => {
      if (sql.includes('AS blocked_count')) diagnostic = {sql, args};
      return tx.query(sql, args);
    }}))};
    const page = await readOutbox(observed, null, 10);
    assert.deepEqual(page.eventos, []);
    assert.equal(page.horizon.blocked_count, 100);
    assert.ok(page.horizon.blocked_age_s >= 120 && page.horizon.blocked_age_s < 3600);
    assert.ok(page.horizon.oldest_unread_age_s >= 120 && page.horizon.oldest_unread_age_s < 3600);
    const [result] = await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + diagnostic.sql, diagnostic.args);
    const root = result['QUERY PLAN'][0].Plan;
    const nodes = [];
    const visit = node => { nodes.push(node); for (const child of node.Plans ?? []) visit(child); };
    visit(root);
    const scans = nodes.filter(node => node['Relation Name'] === 'eventos_salida');
    assert.equal(scans.length, 3);
    for (const scan of scans) {
      assert.match(scan['Node Type'], /^Index(?: Only)? Scan$/);
      assert.ok(scan['Actual Rows'] <= 101, JSON.stringify(scan));
      assert.ok((scan['Rows Removed by Filter'] ?? 0) <= 100, JSON.stringify(scan));
    }
  } finally { release(); await blocker; }
});

test('horizon diagnostics remain bounded with retained read history', {skip: !process.env.OIKSYS_TEST_PG_URL && 'requires real Postgres'}, async t => {
  const other = await testDb(t), db = await testDb(t);
  await db.query(`INSERT INTO eventos_salida (id,tipo,version_tipo,entidad_id,secuencia,sobre,creado_en)
    SELECT 'history-' || n, 'bulk', 1, 'history-' || n, n, '{}'::jsonb, now() - interval '24 days'
    FROM generate_series(1,100000) AS n`);
  const [last] = await db.query('SELECT txid::text,seq FROM eventos_salida ORDER BY eventos_salida.txid DESC,seq DESC LIMIT 1');
  const cursor = Buffer.from(`${last.txid}.${last.seq}`).toString('base64url');
  let release, ready, failed;
  const started = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
  const resume = new Promise(resolve => { release = resolve; });
  const blocker = other.tx(async tx => { await tx.query('SELECT pg_current_xact_id()'); ready(); await resume; });
  blocker.catch(failed);
  try {
    await started;
    const insertBlocked = (first, last) => db.query(`INSERT INTO eventos_salida
      (id,tipo,version_tipo,entidad_id,secuencia,sobre)
      SELECT 'blocked-' || n, 'bulk', 1, 'blocked-' || n, n, '{}'::jsonb FROM generate_series($1::integer,$2::integer) AS n`, [first, last]);
    await insertBlocked(1, 1000);
    await db.query('ANALYZE eventos_salida');
    let diagnostic;
    const observed = {...db, tx: fn => db.tx(tx => fn({...tx, query: (sql, args) => {
      if (sql.includes('AS blocked_count')) diagnostic = {sql, args};
      return tx.query(sql, args);
    }}))};
    const page = await readOutbox(observed, cursor, 10);
    assert.equal(page.horizon.blocked_count, 100);
    const explain = async () => {
      const [result] = await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + diagnostic.sql, diagnostic.args);
      const root = result['QUERY PLAN'][0].Plan, nodes = [];
      const visit = node => { nodes.push(node); for (const child of node.Plans ?? []) visit(child); };
      visit(root);
      const scans = nodes.filter(node => node['Relation Name'] === 'eventos_salida');
      assert.equal(scans.length, 3);
      for (const scan of scans) {
        assert.match(scan['Node Type'], /^Index(?: Only)? Scan$/);
        assert.equal(scan['Index Name'], 'eventos_salida_orden');
        assert.ok((scan['Rows Removed by Filter'] ?? 0) === 0, JSON.stringify(scan));
      }
      assert.deepEqual(scans.map(scan => scan['Actual Rows']).sort((a, b) => a - b), [1, 1, 101]);
      assert.deepEqual(nodes.filter(node => node['Node Type'] === 'Limit').map(node => node['Actual Rows']).sort((a, b) => a - b), [1, 1, 101]);
      return root['Shared Hit Blocks'] + root['Shared Read Blocks'];
    };
    const smallBuffers = await explain();
    await insertBlocked(1001, 100000);
    await db.query('ANALYZE eventos_salida');
    const largeBuffers = await explain();
    console.log(`Horizon probe buffers: 1,000 blocked=${smallBuffers}; 100,000 blocked=${largeBuffers}`);
    assert.ok(largeBuffers <= smallBuffers + 16, `buffer growth: ${smallBuffers} -> ${largeBuffers}`);
  } finally { release(); await blocker; }
});

test('a failure in the sending or in the audit reverts version and audit', async t => {
  const db = await testDb(t), registry = new ClientRegistry(db, () => 1761900000000, true);
  const client = await registry.create(actor, {name:'A'}, yes);
  await db.query("ALTER TABLE eventos_salida ADD CONSTRAINT falla_salida CHECK (secuencia <> 2)");
  await assert.rejects(registry.update(actor, client.id, {version:1, name:'B'}, yes));
  assert.equal((await registry.list()).clients[0].version, 1);
  assert.equal((await db.query('SELECT * FROM oiksys_client_audit')).length, 1);
  assert.equal((await db.query('SELECT * FROM eventos_salida')).length, 1);
  await db.query('ALTER TABLE eventos_salida DROP CONSTRAINT falla_salida');
  const failingDb = { ...db, tx: fn => db.tx(async tx => { await fn(tx); throw new Error('the register fails'); }) };
  const failingRegistry = new ClientRegistry(failingDb, () => 1761900000000, true);
  await assert.rejects(failingRegistry.update(actor, client.id, {version:1, name:'B'}, yes), /the register fails/);
  assert.equal((await registry.list()).clients[0].version, 1);
  assert.equal((await db.query('SELECT * FROM eventos_salida')).length, 1);
  assert.equal((await db.query('SELECT * FROM oiksys_client_audit')).length, 1);
});

test('a route only internal, authenticated and private', async t => {
  const { createServer } = await import('node:http'), { once } = await import('node:events');
  const { createHash } = await import('node:crypto'), { createOutboxService } = await import('../src/events-outbox.mjs');
  const db = await testDb(t), token = 'token-sintetico-de-eventos', hash = createHash('sha256').update(token).digest('hex');
  let internal = false;
  const handler = createOutboxService({db, config:{hash}, isProxy: async () => internal});
  const server = createServer(async (req,res) => { if (!await handler(req,res)) res.writeHead(404).end(); });
  server.listen(0, '127.0.0.1'); await once(server,'listening'); t.after(() => new Promise(r => server.close(r)));
  const url = `http://127.0.0.1:${server.address().port}/internal/eventos/v1/salida/oiksys`;
  assert.equal((await fetch(url)).status,404);
  internal = true;
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(url, {headers:{authorization:'Bearer incorrecto'}})).status,401);
  const headers={authorization:`Bearer ${token}`};
  assert.equal((await fetch(url+'?limite=0',{headers})).status,400);
  assert.equal((await fetch(url+'?desde=malo',{headers})).status,400);
  const future = Buffer.from('18446744073709551615.6').toString('base64url');
  const expired = await fetch(url+'?desde='+future, {headers});
  assert.equal(expired.status, 410);
  assert.deepEqual(await expired.json(), {error: {code: 'cursor_expired'}});
  const response=await fetch(url,{headers}); assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual((await response.json()).eventos,[]);
  await db.query('DELETE FROM eventos_salida_poda');
  const incomplete = await fetch(url, {headers});
  assert.equal(incomplete.status, 503);
  assert.deepEqual(await incomplete.json(), {error: {code: 'unavailable'}});
});

test('the retention expires the earlier cursor without changing the next event', async t => {
  const db = await testDb(t), registry = new ClientRegistry(db, () => 1761900000000, true);
  await registry.create(actor, {name:'A'}, yes);
  await waitForStableOutput(db);
  const before = await readOutbox(db, null, 1);
  await db.query("UPDATE eventos_salida SET creado_en = now() - interval '31 days'");
  await registry.create(actor, {name:'B'}, yes);
  await waitForStableOutput(db);
  await pruneOutbox(db);
  await assert.rejects(readOutbox(db, 'MC4w', 10), /cursor_expired/);
  const page = await readOutbox(db, before.cursor, 10);
  assert.equal(page.eventos.length, 1);
});
