// The address that a person proved to the portal (oiksys.permisos.v1), which is told only to the application that keeps mailboxes.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { writeSite } from "../test-support/just-installed.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("only the application that keeps mailboxes is told which address a person proved", async (t) => {
  const dir = await tempDir(t, "proved-address-"), ISSUER = "https://id.example.test/";
  await writeSite(dir, { applications: ["mail", "plane-tasks"], outside: { mail: "imaps://mail.example.test", "plane-tasks": "https://plane.example.test/demo" } });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  const { createPermissionsService, parseServices, tokenHash, PermissionsStore } = await import("../src/permissions.mjs");
  const { RoleStore } = await import("../src/roles.mjs"), { MATRIX } = await import("../src/installation-roles.mjs");
  const db = await testDb(t), people = [1, 2, 3, 4].map((n) => "00000000-0000-4000-8000-00000000000" + n), [member, unproved, owner, guest] = people, roles = new RoleStore(db, MATRIX, [owner]);
  for (const id of people) {
    await roles.seen({ id, display_name: "Persona " + id.at(-1), is_guest: id === guest });
    await db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1, 'active', 0) ON CONFLICT DO NOTHING", [id]);
  }
  const proves = (id, email, issuer = ISSUER) => db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created,email,email_verified_at) VALUES ($1,$2,$2,0,$3,$4)", [issuer, id, email, email && 1]);
  await proves(member, "marta@taller.example");
  await proves(member, "antes@taller.example", "https://before.example.test/");
  await proves(unproved, null);
  await proves(guest, "fuera@taller.example");
  const names = ["mail", "plane-tasks"], keys = Object.fromEntries(names.map((name) => [name, randomBytes(32).toString("hex")]));
  const services = parseServices(JSON.stringify(Object.fromEntries(names.map((name) => [name, { apps: [name], token_sha256: tokenHash(keys[name]) }]))));
  let issuer = ISSUER;
  const server = createServer(createPermissionsService({ services, store: new PermissionsStore(db, MATRIX, roles), isProxy: async () => true, issuer: () => issuer })).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const said = async (id, name = "mail") => (await fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/personas/${id}`, { headers: { authorization: "Bearer " + keys[name] } })).json();
  assert.equal((await said(member)).email, "marta@taller.example");
  assert.deepEqual([(await said(unproved)).email, (await said(guest)).email], [null, null], "nobody has checked it, and a guest has no mailbox here");
  assert.deepEqual((await Promise.all([owner, member, guest, "00000000-0000-4000-8000-000000000009"].map((id) => said(id)))).map(({ manage_people }) => manage_people), [true, false, false, false], "who administers now, to connect a mailbox of the company");
  const other = await said(member, "plane-tasks");
  assert.deepEqual(["agents_generation" in other, "email" in other, "manage_people" in other], [true, false, false]);
  issuer = null;
  assert.equal((await said(member)).email, null, "without the sign-in of the company nobody has proved any");
  issuer = ISSUER;
  // One that two people proved is not known to be of either, until one of them is no longer here.
  await proves(owner, "marta@taller.example");
  assert.deepEqual([(await said(member)).email, (await said(owner)).email], [null, null]);
  await db.run("UPDATE oiksys_users SET status = 'disabled' WHERE id = $1", [owner]);
  assert.equal((await said(member)).email, "marta@taller.example");
  assert.equal((await said(owner)).manage_people, false, "whoever is no longer here does not administer");
});
