// Links of the installation's own login: the command only reads; the writes go through the admin's session
// (tests/bff-oidc.test.mjs). The audit of the link with Plane keeps both UUIDs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { run, USAGE } from "../src/auth-oidc/identity-links.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { testDb } from "../test-support/pg.mjs";

const ISSUER = "https://id.oiksys.example/application/o/oiksys-app/", SUB = "4c9a6b1e-1d2f-4a3b-9c8d-0e1f2a3b4c5d";
const PLANE = "00000000-0000-4000-8000-000000000002", ADMIN = "00000000-0000-4000-8000-0000000000aa";

test("the CLI only reads: ver; any write shows the usage and touches nothing", async t => {
  const db = await testDb(t), map = new IdentityMap({ db });
  assert.deepEqual(await run(["ver"], { db }), { code: 0, out: "sin personas" });
  await map.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const seen = JSON.parse((await run(["ver", PLANE], { db })).out);
  assert.equal(seen.issuer, ISSUER); assert.equal(seen.subject, SUB); assert.equal(seen.plane_user_id, PLANE);
  const before = (await db.query("SELECT count(*)::int AS n FROM oiksys_identity_audit"))[0].n;
  for (const argv of [["enlazar", ISSUER, "otro", PLANE, "--actor", ADMIN], ["retirar", ISSUER, SUB, "--actor", ADMIN], ["desactivar", PLANE], ["ver", "a", "b"], []])
    assert.deepEqual(await run(argv, { db }), { code: 2, out: USAGE }, argv.join(" "));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM oiksys_identity_audit"))[0].n, before);
  const { generation, ...linked } = await map.resolve(ISSUER, SUB);
  assert.match(generation, /^[0-9a-f-]{36}$/);
  assert.deepEqual(linked, { id: PLANE, plane_user_id: PLANE });
});

test("audit: linking with Plane keeps the OikSys id and the UUID of Plane that was chosen", async t => {
  const db = await testDb(t), map = new IdentityMap({ db });
  const { id } = await map.createUser(ISSUER, SUB, ADMIN);
  await map.linkPlane(id, PLANE, ADMIN);
  await map.linkPlaneUser(ISSUER, "otro-sub", "00000000-0000-4000-8000-000000000003", ADMIN);
  const rows = await db.query("SELECT action, actor, user_id, plane_user_id FROM oiksys_identity_audit WHERE action IN ('plane_linked','user_created_from_plane') ORDER BY id");
  assert.deepEqual(rows, [
    { action: "plane_linked", actor: ADMIN, user_id: id, plane_user_id: PLANE },
    { action: "user_created_from_plane", actor: ADMIN, user_id: "00000000-0000-4000-8000-000000000003", plane_user_id: "00000000-0000-4000-8000-000000000003" }
  ]);
});
