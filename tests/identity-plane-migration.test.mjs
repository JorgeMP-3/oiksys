import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { available, fromPglite, migrate, schemaVersion, splitStatements } from '../src/db.mjs';

test('la migración 11 conserva el vínculo de Plane existente y le asigna generación', async t => {
  const base = await PGlite.create();
  t.after(() => base.close());
  const db = fromPglite(base), all = await available();
  assert.equal(all.find(m => m.version === 10).name, '10_emergencia.sql');
  await db.tx(async tx => {
    await tx.query('CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const { version, name } of all.filter(m => m.version <= 10)) {
      for (const statement of splitStatements(await readFile(new URL(`../src/migraciones/${name}`, import.meta.url), 'utf8'))) await tx.query(statement);
      await tx.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [version, name]);
    }
  });
  const person = '11111111-1111-4111-8111-111111111111', plane = '22222222-2222-4222-8222-222222222222';
  await db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1, $2, 'active', 0)", [person, plane]);
  assert.equal(await schemaVersion(db), 10);
  assert.deepEqual(await migrate(db), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33]);
  assert.deepEqual(await migrate(db), []);
  assert.equal(await schemaVersion(db), 33);
  const [row] = await db.query('SELECT id, plane_user_id, plane_link_generation FROM oiksys_users WHERE id=$1', [person]);
  assert.equal(row.id, person);
  assert.equal(row.plane_user_id, plane);
  assert.match(row.plane_link_generation, /^[0-9a-f-]{36}$/);
  // 12 (#446): the address of the link, empty; an earlier BFF goes on inserting its five values.
  await db.run('INSERT INTO oiksys_identities VALUES ($1, $2, $3, $4, NULL)', ['https://id.test/', 'sub', person, 0]);
  const [link] = await db.query('SELECT email, email_verified_at, generation FROM oiksys_identities WHERE subject=$1', ['sub']);
  assert.deepEqual([link.email, link.email_verified_at], [null, null]);
  assert.match(link.generation, /^[0-9a-f-]{36}$/);
  await assert.rejects(db.run("UPDATE oiksys_identities SET email='a@b.test' WHERE subject='sub'"), 'el correo va con su fecha');
  await assert.rejects(db.run("UPDATE oiksys_identities SET email='A@b.test', email_verified_at=1 WHERE subject='sub'"), 'en minúsculas');
});
