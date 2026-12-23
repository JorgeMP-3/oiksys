import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SettingsStore } from "../src/ajustes.mjs";
import { RoleStore } from "../src/roles.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const owner = { id: "00000000-0000-4000-8000-000000000001", is_owner: true, can_manage_roles: true };

test("GET de ajustes mantiene los valores y su versión aunque otro administrador escriba entre las lecturas", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "requiere conexiones Postgres independientes",
}, async t => {
  const db = await testDb(t), reached = Promise.withResolvers(), resume = Promise.withResolvers();
  t.after(() => resume.resolve());
  const intercept = handle => ({ ...handle,
    query: async (sql, params) => {
      const rows = await handle.query(sql, params);
      if (sql === "SELECT key, value FROM settings") { reached.resolve(); await resume.promise; }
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
  assert.equal(result.body.version, 0, "los valores antiguos no llevan la versión del cambio nuevo");
  assert.equal((await writer.update(owner, { version: result.body.version,
    values: { "administran.roles": ["admin", "management", "administration"] } })).status, 409, "la copia antigua no deshace la revocación");
});

test("dos escrituras con la misma versión solo confirman un cambio y su auditoría", async t => {
  const db = await testDb(t), a = new SettingsStore(db, matrix), b = new SettingsStore(db, matrix);
  const results = await Promise.all([a.update(owner, { version: 0, values: { "personas.incluir_clientes": true } }),
    b.update(owner, { version: 0, values: { "administran.roles": [] } })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await a.version(), 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM settings"))[0].n, 1);
});

for (const endpoint of ["config", "roles"]) test(`un cambio de ${endpoint} que espera el bloqueo no sobrevive a una revocación`, {
  skip: !process.env.OIKSYS_TEST_PG_URL && "requiere conexiones Postgres independientes",
}, async t => {
  const db = await testDb(t), settings = new SettingsStore(db, matrix), roles = new RoleStore(db, matrix, [owner.id], Date.now, settings);
  const member = { id: "00000000-0000-4000-8000-000000000002", is_guest: false };
  await roles.seen(member); await roles.confirm(owner, member.id, "administration");
  const actor = { ...member, ...await roles.effective(member) }, reached = Promise.withResolvers();
  const waitingDb = { ...db, tx: callback => db.tx(tx => callback({ ...tx, query: (sql, params) => {
    if (sql.includes("pg_advisory_xact_lock")) reached.resolve();
    return tx.query(sql, params);
  } })) };
  let pending;
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    pending = endpoint === "config"
      ? new SettingsStore(waitingDb, matrix).update(actor, { version: 1, values: { "administran.roles": ["administration"] } })
      : new RoleStore(waitingDb, matrix, [owner.id], Date.now, settings).confirm(actor, member.id, "management");
    await reached.promise;
    assert.equal((await new SettingsStore(tx, matrix).update(owner, { version: 0, values: { "administran.roles": ["management"] } })).status, 200);
  });
  assert.equal((await pending).status, 403);
  assert.equal((await roles.effective(member)).can_manage_roles, false);
  assert.equal(await settings.version(), 1);
});
