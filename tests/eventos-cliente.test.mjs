import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { ClientRegistry } from '../src/clientes.mjs';
import { emitirCliente, leerSalida, podarSalida } from '../src/eventos-salida.mjs';
import { testDb } from '../test-support/pg.mjs';

const actor = '00000000-0000-4000-8000-000000000001', project = '11111111-1111-4111-8111-111111111111';
const yes = async () => true;

// Transaction IDs and snapshot xmin are cluster-wide, even across test databases.
// Another suite can temporarily keep committed rows beyond the stable output horizon.
async function waitForStableOutput(db) {
  if (!process.env.OIKSYS_TEST_PG_URL) return;
  const deadline = Date.now() + 15000;
  while (true) {
    const [row] = await db.query(`SELECT COALESCE(bool_and(txid < pg_snapshot_xmin(pg_current_snapshot())), true) AS stable
      FROM eventos_salida`);
    if (row.stable) return;
    if (Date.now() >= deadline) throw new Error('Timed out waiting for the Postgres snapshot horizon');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
test('salida apagada y eventos de versiones con foto y acciones ordenadas', async t => {
  const db = await testDb(t), consultas = [];
  const observada = { ...db, tx: fn => db.tx(tx => fn({ ...tx, query: (sql, p) => { consultas.push(sql); return tx.query(sql,p); }, run: (sql,p) => { consultas.push(sql); return tx.run(sql,p); } })) };
  const off = new ClientRegistry(observada, () => 1761900000000);
  const old = await off.create(actor, {name: 'Antes'}, yes);
  assert.equal((await db.query('SELECT * FROM eventos_salida')).length, 0);
  assert.ok(consultas.every(sql => !sql.includes('eventos_salida')));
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
  const first = await leerSalida(db, null, 1), second = await leerSalida(db, first.cursor, 1);
  assert.equal(first.horizon.blocked_count, 0);
  assert.equal(first.horizon.blocked_age_s, 0);
  assert.equal(first.hay_mas, true); assert.deepEqual(first.eventos, [rows[0]]); assert.deepEqual(second.eventos, [rows[1]]);
  assert.ok(old.id !== client.id);
});

test('filas estables: una transacción anterior confirmada tarde no se pierde', {skip: !process.env.OIKSYS_TEST_PG_URL && 'requiere Postgres con conexiones independientes'}, async t => {
  const db = await testDb(t);
  const inicio = await leerSalida(db, null, 10);
  let release, ready, failed;
  const abierta = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
  const continuar = new Promise(resolve => { release = resolve; });
  const cliente = id => ({id, version:1, state:'active', plane:null});
  let pidLenta, seqLenta;
  const lenta = db.tx(async tx => {
    pidLenta = (await tx.query('SELECT pg_backend_pid() AS pid'))[0].pid;
    await emitirCliente(tx, cliente('cl_00000000000000000000000001'), ['client_created'], actor, Date.now());
    seqLenta = (await tx.query('SELECT seq FROM eventos_salida'))[0].seq;
    ready();
    await continuar;
  });
  lenta.catch(failed);
  try {
    await abierta;
    await db.tx(async tx => {
      const pidRapida = (await tx.query('SELECT pg_backend_pid() AS pid'))[0].pid;
      assert.notEqual(pidRapida, pidLenta);
      await emitirCliente(tx, cliente('cl_00000000000000000000000002'), ['client_created'], actor, Date.now());
      assert.ok((await tx.query('SELECT seq FROM eventos_salida'))[0].seq > seqLenta);
    });
    const primera = await leerSalida(db, inicio.cursor, 10);
    assert.deepEqual(primera.eventos, []);
    assert.equal(primera.cursor, inicio.cursor);
  } finally { release(); await lenta; }
  await waitForStableOutput(db);
  const segunda = await leerSalida(db, inicio.cursor, 1);
  assert.deepEqual(segunda.eventos.map(e => e.entidad.id), ['cl_00000000000000000000000001']);
  assert.equal(segunda.hay_mas, true);
  const tercera = await leerSalida(db, segunda.cursor, 1);
  assert.deepEqual(tercera.eventos.map(e => e.entidad.id), ['cl_00000000000000000000000002']);
  assert.deepEqual((await leerSalida(db, tercera.cursor, 10)).eventos, []);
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
    const stalled = await leerSalida(db, null, 10);
    assert.deepEqual(stalled.eventos, []);
    assert.equal(stalled.horizon.blocked_count, 1);
    assert.ok(stalled.horizon.blocked_age_s >= 24 * 86400);
    assert.ok(stalled.horizon.oldest_unread_age_s >= 24 * 86400);
  } finally { release(); await blocker; }
  await waitForStableOutput(db);
  assert.deepEqual((await leerSalida(db, null, 10)).eventos.map(e => e.entidad.id), [client.id]);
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
    const page = await leerSalida(observed, null, 10);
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
  const [last] = await db.query('SELECT txid::text,seq FROM eventos_salida ORDER BY txid DESC,seq DESC LIMIT 1');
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
    const page = await leerSalida(observed, cursor, 10);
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

test('un fallo en la salida o en el registro revierte versión y auditoría', async t => {
  const db = await testDb(t), registry = new ClientRegistry(db, () => 1761900000000, true);
  const client = await registry.create(actor, {name:'A'}, yes);
  await db.query("ALTER TABLE eventos_salida ADD CONSTRAINT falla_salida CHECK (secuencia <> 2)");
  await assert.rejects(registry.update(actor, client.id, {version:1, name:'B'}, yes));
  assert.equal((await registry.list()).clients[0].version, 1);
  assert.equal((await db.query('SELECT * FROM oiksys_client_audit')).length, 1);
  assert.equal((await db.query('SELECT * FROM eventos_salida')).length, 1);
  await db.query('ALTER TABLE eventos_salida DROP CONSTRAINT falla_salida');
  const failingDb = { ...db, tx: fn => db.tx(async tx => { await fn(tx); throw new Error('fallo registro'); }) };
  const failingRegistry = new ClientRegistry(failingDb, () => 1761900000000, true);
  await assert.rejects(failingRegistry.update(actor, client.id, {version:1, name:'B'}, yes), /fallo registro/);
  assert.equal((await registry.list()).clients[0].version, 1);
  assert.equal((await db.query('SELECT * FROM eventos_salida')).length, 1);
  assert.equal((await db.query('SELECT * FROM oiksys_client_audit')).length, 1);
});

test('ruta solo interna, autenticada y privada', async t => {
  const { createServer } = await import('node:http'), { once } = await import('node:events');
  const { createHash } = await import('node:crypto'), { createSalidaService } = await import('../src/eventos-salida.mjs');
  const db = await testDb(t), token = 'token-sintetico-de-eventos', hash = createHash('sha256').update(token).digest('hex');
  let internal = false;
  const handler = createSalidaService({db, config:{hash}, isProxy: async () => internal});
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
  const response=await fetch(url,{headers}); assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual((await response.json()).eventos,[]);
});

test('la retención caduca el cursor anterior sin cambiar el evento siguiente', async t => {
  const db = await testDb(t), registry = new ClientRegistry(db, () => 1761900000000, true);
  await registry.create(actor, {name:'A'}, yes);
  await waitForStableOutput(db);
  const before = await leerSalida(db, null, 1);
  await db.query("UPDATE eventos_salida SET creado_en = now() - interval '31 days'");
  await registry.create(actor, {name:'B'}, yes);
  await waitForStableOutput(db);
  await podarSalida(db);
  await assert.rejects(leerSalida(db, 'MC4w', 10), /cursor_expired/);
  const page = await leerSalida(db, before.cursor, 10);
  assert.equal(page.eventos.length, 1);
});

test('vuelta: el BFF de esquema 19 arranca y escribe sobre una base migrada a 20', async t => {
  const { execFileSync } = await import('node:child_process');
  const { mkdir, symlink } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const { once } = await import('node:events');
  const { randomBytes } = await import('node:crypto');
  const { tempDir } = await import('../test-support/tmp.mjs');
  // origin/main al preparar esta prueba: el código anterior, no una copia de los módulos de esta PR.
  const anterior = '6c9c3cb423e0196012468fefb0a3cb91675fb8a6';
  const dir = await tempDir(t, 'bff-19-sobre-20-');
  await mkdir(join(dir, 'codigo'));
  const tar = execFileSync('git', ['archive', anterior, 'src', 'content', 'public', 'package.json'], { maxBuffer: 200 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-', '-C', join(dir, 'codigo')], { input: tar });
  await symlink(join(process.cwd(), 'node_modules'), join(dir, 'codigo', 'node_modules'));
  const old = name => import(pathToFileURL(join(dir, 'codigo', 'src', name)).href);
  const [{ migrate, ready, REQUIRED_SCHEMA }, { ClientRegistry: OldRegistry }, { createBffServer }] = await Promise.all([
    old('db.mjs'), old('clientes.mjs'), old('server.mjs')]);
  const db = await testDb(t);
  assert.equal(REQUIRED_SCHEMA, 19);
  assert.equal((await db.query('SELECT max(version)::int AS version FROM schema_migrations'))[0].version, 32);
  assert.deepEqual(await migrate(db), []);
  assert.equal(await ready(db), true);
  const matrix = JSON.parse(await (await import('node:fs/promises')).readFile(join(dir, 'codigo', 'content', 'roles.json'), 'utf8'));
  const bff = createBffServer({key: randomBytes(32), secret:'s'.repeat(40), ownerIds:[actor], matrix, workspace:'test', dist:dir}, {db});
  bff.listen(0, '127.0.0.1'); await once(bff, 'listening');
  t.after(() => new Promise(resolve => bff.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${bff.address().port}/healthz`);
  assert.equal(response.status, 200); assert.equal((await response.json()).status, 'ok');
  const registry = new OldRegistry(db, () => 1761900000000);
  const client = await registry.create(actor, {name:'Cliente sintético'}, yes);
  assert.equal(client.version, 1);
  assert.equal((await registry.list()).clients[0].id, client.id);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM oiksys_client_audit'))[0].n, 1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM eventos_salida'))[0].n, 0);
});
