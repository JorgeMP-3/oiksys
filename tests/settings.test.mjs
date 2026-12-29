import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SettingsStore } from "../src/admin-settings.mjs";
import { RoleStore } from "../src/roles.mjs";
import { PermissionsStore } from "../src/permissions.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const owner = { id: "00000000-0000-4000-8000-000000000001", is_owner: true, can_manage_roles: true };

test("GET of settings keeps the values and their version even if another administrator writes between the reads", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "needs independent Postgres connections",
}, async t => {
  const db = await testDb(t), reached = Promise.withResolvers(), resume = Promise.withResolvers();
  t.after(() => resume.resolve());
  const intercept = handle => ({ ...handle,
    query: async (sql, params) => {
      const rows = await handle.query(sql, params);
      if (sql === "SELECT key, value FROM settings WHERE key NOT LIKE 'company.%'") { reached.resolve(); await resume.promise; }
      return rows;
    },
    tx: callback => handle.tx(tx => callback(intercept(tx))),
  });
  const reader = new SettingsStore(intercept(db), matrix), writer = new SettingsStore(db, matrix);
  const reading = reader.read(owner); await reached.promise;
  assert.equal((await writer.update(owner, { version: 0, values: { "administran.roles": [] } })).status, 200);
  resume.resolve();
  const result = await reading;
  assert.deepEqual(result.body.settings.find(s => s.key === "administran.roles").value, ["admin", "management", "administration"]);
  assert.equal(result.body.version, 0, "the old values do not carry the version of the new change");
  assert.equal((await writer.update(owner, { version: result.body.version,
    values: { "administran.roles": ["admin", "management", "administration"] } })).status, 409, "the old copy does not undo the revocation");
});

test("two writes with the same version confirm only one change and its audit", async t => {
  const db = await testDb(t), a = new SettingsStore(db, matrix), b = new SettingsStore(db, matrix);
  const results = await Promise.all([a.update(owner, { version: 0, values: { "personas.incluir_clientes": true } }),
    b.update(owner, { version: 0, values: { "administran.roles": [] } })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await a.version(), 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM settings"))[0].n, 1);
});

for (const endpoint of ["config", "roles", "permisos"]) test(`a change of ${endpoint} waiting for the lock respects a concurrent ${endpoint === "permisos" ? "promotion" : "revocation"}`, {
  skip: !process.env.OIKSYS_TEST_PG_URL && "needs independent Postgres connections",
}, async t => {
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const member = { id: "00000000-0000-4000-8000-000000000002", is_guest: false };
  const target = { id: "00000000-0000-4000-8000-000000000003", is_guest: false };
  await roles.seen(target);
  await roles.seen(member); await roles.confirm(owner, member.id, "administration");
  const actor = { ...member, ...await roles.effective(member) }, reached = Promise.withResolvers();
  const waitingDb = { ...db, tx: callback => db.tx(tx => callback({ ...tx, query: (sql, params) => {
    if (sql.includes("pg_advisory_xact_lock")) reached.resolve();
    return tx.query(sql, params);
  } })) };
  let pending;
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    const waiting = new RoleStore(waitingDb, matrix, [owner.id], Date.now, settings);
    if (endpoint === "config") pending = new SettingsStore(waitingDb, matrix).update(actor, { version: 1, values: { "personas.incluir_clientes": true } });
    if (endpoint === "roles") pending = waiting.confirm(actor, target.id, "studio");
    if (endpoint === "permisos") pending = new PermissionsStore(waitingDb, matrix, waiting).update(actor, { version: 0,
      changes: [{ kind: "persona", user_id: target.id, app: "anuncios", action: "leer", clients: "*" }] }, handle => roles.effective(member, handle));
    await reached.promise;
    if (endpoint === "permisos") {
      assert.equal((await new RoleStore(tx, matrix, [owner.id], Date.now, settings).confirm(owner, target.id, "management")).status, 200);
    } else assert.equal((await new SettingsStore(tx, matrix).update(owner, { version: 0, values: { "administran.roles": ["management"] } })).status, 200);
  });
  assert.equal((await pending).status, 403);
  assert.equal((await roles.effective(member)).can_manage_roles, endpoint === "permisos");
  assert.equal((await roles.effective(target)).can_manage_roles, endpoint === "permisos");
  assert.equal(await settings.version(), endpoint === "permisos" ? 0 : 1);
  assert.equal((await db.query("SELECT * FROM permisos_persona")).length, 0);
});
