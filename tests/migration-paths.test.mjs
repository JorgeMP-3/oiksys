import assert from "node:assert/strict";
import test from "node:test";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { available, migrate, ready, REQUIRED_SCHEMA, schemaVersion } from "../src/db.mjs";

// Two branches once took the same number, each right on its own. Where an installation comes from must not show in what it
// ends with: a new one, one from before the to-dos (36), and one that already keeps them (39) and has work in it.
const [owner, employee, client] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "cl_00000000000000000000000000"];

async function installedAt(t, last) {
  const db = await testDb(t, { empty: true });
  if (!last) return db;
  // The release of then: the same runner, with the steps it had.
  const steps = new URL("../src/migrations/", import.meta.url), then = await tempDir(t, "steps-");
  for (const { version, name } of await available()) if (version <= last) await cp(new URL(name, steps), join(then, name));
  await migrate(db, pathToFileURL(then + "/"));
  for (const id of [owner, employee]) await db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1,'active',0)", [id]);
  await db.run("INSERT INTO oiksys_clients VALUES ($1,'Mesa','active',1,123,123)", [client]);
  await db.run("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('entrada.un_boton','true',$1,0)", [owner]);
  if (last >= 39) await db.run(`INSERT INTO work_todos (id,title,client_id,created_by,assignee_id,assigned_by,done,done_at,done_by)
    VALUES ('finished','Barnizar',$1,$2,$3,$2,true,1783504800000,$3)`, [client, owner, employee]);
  return db;
}

/** Every table with its columns in order, its rules, its indexes and its sequences, as PostgreSQL says them. */
const shape = async db => ({
  columns: await db.query(`SELECT table_name, column_name, ordinal_position, data_type, is_nullable, column_default
    FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`),
  rules: await db.query(`SELECT conrelid::regclass::text AS of, conname, pg_get_constraintdef(oid) AS says
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2`),
  indexes: await db.query("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname"),
  sequences: await db.query("SELECT sequence_name, data_type FROM information_schema.sequences WHERE sequence_schema = 'public' ORDER BY 1"),
});

test("a new installation, one at 36 and one at 39 with its work end with the same schema and what they had", async t => {
  const every = (await available()).map(one => one.version), ended = new Map();
  for (const last of [0, 36, 39]) {
    const db = await installedAt(t, last);
    assert.deepEqual(await migrate(db), every.filter(version => version > last), `from ${last}`);
    assert.equal(await schemaVersion(db), REQUIRED_SCHEMA);
    assert.equal(await ready(db), true);
    assert.deepEqual(await migrate(db), [], "repeating does nothing");
    ended.set(last, await shape(db));
    if (!last) continue;
    assert.equal((await db.query("SELECT count(*)::int AS n FROM oiksys_users"))[0].n, 2);
    assert.deepEqual(await db.query("SELECT id, name FROM oiksys_clients"), [{ id: client, name: "Mesa" }]);
    assert.equal((await db.query("SELECT value FROM settings WHERE key='entrada.un_boton'"))[0].value, "true");
    if (last === 39) assert.deepEqual(await db.query("SELECT id, done, done_by, done_at FROM work_todos"),
      [{ id: "finished", done: true, done_by: employee, done_at: 1783504800000 }]);
  }
  for (const last of [36, 39]) assert.deepEqual(ended.get(last), ended.get(0), `from ${last}`);
  const tables = new Set(ended.get(0).columns.map(one => one.table_name));
  for (const name of ["work_todos", "work_todo_notices", "work_later", "problems", "problem_messages"]) assert.ok(tables.has(name), name);
});
