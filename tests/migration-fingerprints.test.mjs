import assert from "node:assert/strict";
import { appendFile, cp, rename, writeFile } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { migrate, readMigrations, REQUIRED_SCHEMA, schemaVersion } from "../src/db.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import fingerprints from "./fixtures/migration-fingerprints.json" with { type: "json" };

test("published portal migrations are append-only", async () => {
  const migrations = await readMigrations();
  for (const { version, name, fingerprint } of migrations) {
    assert.equal(fingerprints[version], fingerprint, fingerprints[version]
      ? `${name} changed. Restore it and add a new migration instead.`
      : `Add "${version}": "${fingerprint}" to tests/fixtures/migration-fingerprints.json for ${name}.`);
  }
  assert.equal(migrations.length, Object.keys(fingerprints).length, "Restore missing migrations and add a new migration instead.");
  assert.equal(migrations.length, REQUIRED_SCHEMA);
});

const history = db => db.query("SELECT version, name, applied_at, fingerprint FROM schema_migrations ORDER BY version");

test("legacy history gains fingerprints without replaying SQL or rewriting names and dates", async t => {
  const db = await testDb(t);
  const original = await history(db);
  assert.deepEqual(original.map(row => row.fingerprint), Object.values(fingerprints));
  await db.query("ALTER TABLE schema_migrations DROP COLUMN fingerprint");
  assert.equal(await schemaVersion(db), REQUIRED_SCHEMA);
  assert.deepEqual(await migrate(db), []);
  assert.deepEqual(await history(db), original);
  assert.deepEqual(await migrate(db), []);
});

test("translated files match, but changed SQL blocks pending migrations and leaves version readable", async t => {
  const db = await testDb(t);
  const original = await history(db);
  const directory = pathToFileURL(await tempDir(t, "translated-") + "/");
  await cp(new URL("../src/migraciones/", import.meta.url), directory, { recursive: true });
  const translated = new URL("1_translated.sql", directory);
  await rename(new URL(original[0].name, directory), translated);
  await appendFile(translated, "\n-- Translated comment\n");
  assert.deepEqual(await migrate(db, directory), []);
  await appendFile(translated, "SELECT 'changed';\n");
  await writeFile(new URL(`${REQUIRED_SCHEMA + 1}_pending.sql`, directory), "CREATE TABLE pending (id integer);\n");
  await assert.rejects(migrate(db, directory), /1_translated\.sql.*Restaura.*migración nueva/);
  assert.equal(await schemaVersion(db), REQUIRED_SCHEMA);
  assert.deepEqual(await history(db), original);
  assert.equal((await db.query("SELECT to_regclass('pending') AS pending"))[0].pending, null);
});

test("repeat migration can finish while a backup holds a read lock", {
  skip: process.env.OIKSYS_TEST_PG_URL ? false : "Needs two PostgreSQL connections",
}, async t => {
  const db = await testDb(t);
  await db.tx(async reader => {
    assert.equal(await schemaVersion(reader), REQUIRED_SCHEMA);
    await db.tx(async writer => {
      await writer.query("SET LOCAL lock_timeout = '1s'");
      assert.deepEqual(await migrate(writer), []);
    });
    assert.equal(await schemaVersion(reader), REQUIRED_SCHEMA);
  });
});
