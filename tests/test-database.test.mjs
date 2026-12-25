import assert from "node:assert/strict";
import test from "node:test";
import { REQUIRED_SCHEMA, schemaVersion } from "../src/db.mjs";
import { testDb } from "../test-support/pg.mjs";

test("the first test database can be changed and closed without affecting later callers", async t => {
  await t.test("modify the initial database", async child => {
    const first = await testDb(child);
    assert.equal(await schemaVersion(first), REQUIRED_SCHEMA);
    await first.query("CREATE TABLE private_fixture (id integer)");
  });
  const next = await testDb(t);
  assert.equal(await schemaVersion(next), REQUIRED_SCHEMA);
  assert.equal((await next.query("SELECT to_regclass('private_fixture') AS fixture"))[0].fixture, null);
});
