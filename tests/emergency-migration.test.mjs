import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDb } from '../test-support/pg.mjs';
import { available, migrate, ready, schemaVersion, splitStatements } from '../src/db.mjs';

test('migration 10 is applied over existing access, permissions and register without changing their data', async t => {
  const db = await testDb(t, { empty: true });
  const migrations = await available();
  assert.deepEqual(migrations.map(m => m.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  await db.query('CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const { version, name } of migrations.filter(m => m.version <= 9)) {
    for (const sql of splitStatements(await readFile(new URL(`../src/migrations/${name}`, import.meta.url), 'utf8'))) await db.query(sql);
    await db.run('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [version, name]);
  }
  await db.run("INSERT INTO role_access VALUES ('paid','results','none','admin',123)");
  await db.run("INSERT INTO permisos_rol VALUES ('paid','crm','leer','\"*\"','admin',123)");
  await db.run("INSERT INTO oiksys_clients VALUES ('cl_00000000000000000000000000','Cliente','active',1,123,123)");
  assert.equal(await schemaVersion(db), 9);
  assert.equal(await ready(db), false);
  assert.deepEqual(await migrate(db), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  assert.equal(await ready(db), true);
  assert.deepEqual(await migrate(db), []);
  assert.equal((await db.query("SELECT level FROM role_access WHERE role='paid' AND section='results'"))[0].level, 'none');
  assert.equal((await db.query("SELECT clients FROM permisos_rol WHERE role='paid' AND app='crm' AND action='leer'"))[0].clients, '"*"');
  assert.equal((await db.query("SELECT name FROM oiksys_clients WHERE id='cl_00000000000000000000000000'"))[0].name, 'Cliente');
  assert.equal((await db.query("SELECT to_regclass('emergency_codes') AS table_name"))[0].table_name, 'emergency_codes');
});
