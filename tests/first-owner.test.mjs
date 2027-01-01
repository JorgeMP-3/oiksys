// The first owner's permissions belong to the person. The installer writes them once with the account.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { testDb } from "../test-support/pg.mjs";

const start = await justInstalled({ after });
const { OWNER, ANA } = await import("../test-support/tools.mjs");
const { INSTALLATION } = await import("../src/installation.mjs");
const { MATRIX } = await import("../src/installation-roles.mjs");
const { Membership } = await import("../src/membership.mjs");
const { RoleStore } = await import("../src/roles.mjs");
const { PermissionsStore } = await import("../src/permissions.mjs");
const { ClientRegistry } = await import("../src/clients.mjs");
const { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs");
const { installOwner } = await import("../src/auth-oidc/first-owner.mjs");
const { auditLog } = await import("../src/audit-log.mjs");
const owner = { id: OWNER, can_manage_roles: true, is_owner: true };
const initial = { clientes: { leer: "*" }, context: { leer: "*", editar: "*", confirmar: "*" } };

async function open(db, owners) {
  const roles = new RoleStore(db, MATRIX, owners);
  roles.membership = new Membership(db, "1", undefined, owners);
  await roles.membership.prepare();
  const store = new PermissionsStore(db, MATRIX, roles);
  await store.prepareList();
  return store;
}

test("the first owner gets four recorded grants, and another owner or administrator inherits none of them", async t => {
  const company = await start();
  t.after(company.close);
  const { db } = company, permissions = await open(db, [OWNER]);
  const { body } = await permissions.read(owner);
  assert.deepEqual(body.exceptions, { [OWNER]: initial });
  assert.equal(body.version, 4);
  assert.deepEqual(body.templates.admin, { mcp: { leer: "*" } });
  const entries = (await auditLog(db, { limit: 50 })).entries.filter(one => one.kind === "permiso");
  assert.deepEqual(entries.map(one => one.app + "." + one.operation).sort(),
    ["clientes.leer", "context.confirmar", "context.editar", "context.leer"]);
  for (const one of entries) assert.deepEqual([one.actor.id, one.scope, one.target.id, one.before, one.after],
    ["bff:install", "persona", OWNER, null, "*"]);
  const registry = new ClientRegistry(db);
  const clients = await Promise.all(["Taller", "Escuela"].map(name => registry.create(OWNER, { name }, async () => true)));
  await db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [ANA]);
  for (const owners of [[OWNER], [OWNER, ANA], [ANA]]) {
    const now = await open(db, owners);
    for (const { id } of clients) for (const [app, actions] of Object.entries(initial)) for (const action of Object.keys(actions)) {
      assert.equal((await now.check(OWNER, app, action, id)).permitido, true);
      assert.equal((await now.check(ANA, app, action, id)).permitido, false);
    }
    assert.equal(await now.version(), 4);
  }
});

test("an owner can narrow or withdraw the grants and starting again does not restore them", async t => {
  const company = await start();
  t.after(company.close);
  const { db } = company, permissions = await open(db, [OWNER]);
  const change = (app, action, clients) => ({ kind: "persona", user_id: OWNER, app, action, clients });
  const { id } = await new ClientRegistry(db).create(OWNER, { name: "Escuela" }, async () => true);
  const changes = [change("clientes", "leer", [id]), change("context", "confirmar", null)];
  assert.equal((await permissions.update(owner, { version: 4, changes }, async () => owner)).status, 200);
  const next = await open(db, [OWNER]);
  const later = await new ClientRegistry(db).create(OWNER, { name: "Taller" }, async () => true);
  assert.equal((await next.check(OWNER, "context", "leer", id)).permitido, true);
  assert.equal((await next.check(OWNER, "context", "confirmar", id)).permitido, false);
  assert.equal((await next.check(OWNER, "clientes", "leer", later.id)).permitido, false);
  assert.equal(await next.version(), 6);
});

test("an existing directory with no client permissions stays that way on upgrade", async t => {
  const db = await testDb(t), subject = randomUUID();
  await new IdentityMap({ db }).firstOwner(INSTALLATION.loginIssuer, subject, OWNER);
  const { id } = await new ClientRegistry(db).create(OWNER, { name: "Escuela" }, async () => true);
  await assert.rejects(installOwner(db, INSTALLATION.loginIssuer, subject, OWNER), /directory_not_empty/);
  const permissions = await open(db, [OWNER]);
  assert.deepEqual((await permissions.read(owner)).body.exceptions, {});
  assert.equal((await permissions.check(OWNER, "clientes", "leer", id)).permitido, false);
  assert.equal(await permissions.version(), 0);
});

test("failure to record the last permission rolls back the account and all grants, and a retry installs once", async t => {
  const db = await testDb(t), subject = randomUUID();
  const install = () => installOwner(db, INSTALLATION.loginIssuer, subject, OWNER);
  await db.run("ALTER TABLE permisos_audit ADD CONSTRAINT interrupted CHECK (action <> 'confirmar')");
  await assert.rejects(install(), /interrupted/);
  for (const table of ["oiksys_users", "oiksys_identities", "local_membership", "permisos_persona", "permisos_audit"])
    assert.deepEqual(await db.query("SELECT 1 FROM " + table), [], table);
  await db.run("ALTER TABLE permisos_audit DROP CONSTRAINT interrupted");
  await install();
  await assert.rejects(install(), /directory_not_empty/);
  const permissions = await open(db, [OWNER]);
  assert.equal(await permissions.version(), 4);
});
