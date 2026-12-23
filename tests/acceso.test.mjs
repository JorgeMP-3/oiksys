import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AccessStore, currentActor } from "../src/acceso.mjs";
import { RoleStore } from "../src/roles.mjs";
import { testDb } from "../test-support/pg.mjs";

const seed = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));

test("acceso (oiksys#140): si la base no responde vale la semilla, nunca más abierta", async () => {
  const down = new AccessStore({ query: async () => { throw new Error("sin base"); } }, seed, null);
  assert.deepEqual(await down.forRole("agile"), seed.roles.find(r => r.id === "agile").access);
  assert.equal(await down.forRole(null), null);
  const rows = [{ role: "agile", section: "studio", level: "full" }, { role: "client", section: "home", level: "full" },
    { role: "agile", section: "nada", level: "full" }, { role: "agile", section: "results", level: "raro" },
    { role: "agile", section: "administration", level: "full" }];
  const up = new AccessStore({ query: async () => rows }, seed, null);
  const agile = await up.forRole("agile");
  assert.equal(agile.studio, "full", "lo guardado manda sobre la semilla");
  assert.equal(agile.results, "full", "un nivel raro no cuenta");
  assert.equal(agile.administration, "partial", "un módulo no se cambia desde la base");
  assert.equal(agile.nada, undefined);
  assert.equal((await up.forRole("client")).home, "none", "el rol cliente no se toca desde la base");
});

// Two real connections (#247): a logout that arrives between the check of the actor and the INSERT waits for the write;
// it never answers before the write ends. It cannot be tested with PGlite (one connection).
test("acceso: un logout entre la comprobación y la escritura espera a que la escritura termine", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "requiere conexiones Postgres independientes", timeout: 20_000,
}, async t => {
  const db = await testDb(t), ownerId = "00000000-0000-4000-8000-000000000001";
  const roles = new RoleStore(db, seed, [ownerId]);
  // The effective actor, as the server gives it: an owner and with can_manage_roles.
  const owner = await roles.seen({ id: ownerId, is_guest: false });
  assert.equal(owner.can_manage_roles, true);
  await db.run("INSERT INTO sessions (id, tokens, csrf, expires) VALUES ('s1', 'x', 'c', $1)", [Date.now() + 3_600_000]);
  const reached = Promise.withResolvers(), resume = Promise.withResolvers();
  t.after(() => resume.resolve());
  const paused = { ...db, tx: callback => db.tx(tx => callback({ ...tx, query: async (sql, params) => {
    if (sql.startsWith("SELECT count(*)::int AS n FROM role_access_audit")) { reached.resolve(); await resume.promise; }
    return tx.query(sql, params);
  } })) };
  const store = new AccessStore(paused, seed, roles);
  const writing = store.update(owner, { version: 0, changes: [{ role: "agile", section: "studio", level: "full" }] },
    tx => currentActor(tx, roles, owner, "s1", Date.now(), async () => true));
  // If the write ends without reaching the barrier (403, error), the test fails here instead of waiting for ever.
  const early = await Promise.race([reached.promise.then(() => null), writing.then(result => result, error => error)]);
  assert.equal(early, null, `la escritura terminó antes de la barrera: ${JSON.stringify(early?.body ?? early?.message ?? early)}`);
  // The logout goes through another connection of the pool: with FOR SHARE on the session, its DELETE waits for the
  // write to finish.
  let loggedOut = false;
  const logout = db.tx(tx => tx.run("DELETE FROM sessions WHERE id='s1'")).then(() => { loggedOut = true; });
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(loggedOut, false, "el logout espera: la sesión estaba viva cuando se comprobó y lo sigue hasta escribir");
  resume.resolve();
  assert.equal((await writing).status, 200);
  await logout;
  assert.equal((await db.query("SELECT count(*)::int AS n FROM sessions"))[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM role_access_audit"))[0].n, 1, "la escritura entró entera");
});
