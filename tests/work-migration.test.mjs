import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { testDb } from "../test-support/pg.mjs";
import { available, migrate, ready, splitStatements } from "../src/db.mjs";

test("migration 39 keeps the to-dos, notices and marks written before it, and invents neither who finished them nor when", async t => {
  const db = await testDb(t, { empty: true });
  await db.query("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  for (const { version, name } of (await available()).filter(one => one.version <= 38)) {
    for (const sql of splitStatements(await readFile(new URL(`../src/migrations/${name}`, import.meta.url), "utf8"))) await db.query(sql);
    await db.run("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, name]);
  }
  const [owner, employee, client] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "cl_00000000000000000000000000"];
  for (const id of [owner, employee]) await db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1,'active',0)", [id]);
  await db.run("INSERT INTO oiksys_clients VALUES ($1,'Mesa','active',1,123,123)", [client]);
  await db.run(`INSERT INTO work_todos (id,title,client_id,created_by,assignee_id,assigned_by,done) VALUES
    ('open','Lijar',$1,$2,$3,$2,false), ('finished','Barnizar',$1,$2,$3,$2,true)`, [client, owner, employee]);
  await db.run("INSERT INTO work_todo_notices (id,todo_id,user_id,actor_id,kind) VALUES ('n1','open',$1,$2,'assigned')", [employee, owner]);
  await db.run("INSERT INTO work_later VALUES ($1,'todos','open','2026-07-08')", [employee]);

  assert.deepEqual(await migrate(db), [39, 40]);
  assert.equal(await ready(db), true);
  assert.deepEqual(await db.query("SELECT id,title,assignee_id,done,done_at,done_by,revision FROM work_todos ORDER BY id"), [
    { id: "finished", title: "Barnizar", assignee_id: employee, done: true, done_at: null, done_by: null, revision: 1 },
    { id: "open", title: "Lijar", assignee_id: employee, done: false, done_at: null, done_by: null, revision: 1 }]);
  assert.deepEqual(await db.query("SELECT id,seen,created_at FROM work_todo_notices"), [{ id: "n1", seen: false, created_at: null }]);
  assert.equal((await db.query("SELECT count(*)::int AS marks FROM work_later"))[0].marks, 1);
});
