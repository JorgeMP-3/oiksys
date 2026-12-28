// The worst cases of docs/access-removal.md. THEY FAIL TODAY, on purpose: they say what step 1 of the Core needs
// (docs/core.md, proposed rules 3 and 4). Only invented people and clients.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PermissionsStore } from "../src/permissions.mjs";
import { RoleStore } from "../src/roles.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { myClients } from "../src/my-clients.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const LUIS = "00000000-0000-4000-8000-000000000001", MARTA = "00000000-0000-4000-8000-000000000002", NORA = "00000000-0000-4000-8000-000000000003";

// Luis owns the company, Marta works in it («paid») and Nora administers it («admin») without being an owner.
async function company(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [LUIS]), registry = new ClientRegistry(db);
  for (const [id, display_name] of [[LUIS, "Luis"], [MARTA, "Marta"], [NORA, "Nora"]]) await roles.seen({ id, display_name, is_guest: false });
  for (const [id, role] of [[MARTA, "paid"], [NORA, "admin"]]) await db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [id, role, LUIS]);
  const bakery = (await registry.create(LUIS, { name: "Panadería" }, async () => true)).id;
  const workshop = (await registry.create(LUIS, { name: "Taller" }, async () => true)).id;
  const store = new PermissionsStore(db, matrix, roles);
  const actor = async (id, tx) => ({ id, ...await roles.effective({ id, is_guest: false }, tx) });
  // What the panel does when it saves: the same function, with the version it has just read.
  const save = async (who, changes) => store.update(await actor(who), { version: await store.version(), changes }, tx => actor(who, tx));
  const person = (app, action, clients) => ({ kind: "persona", user_id: MARTA, app, action, clients });
  const listed = async id => (await myClients(store, { id, projects: [] }, false)).clients.map(client => client.id);
  return { store, save, person, listed, bakery, workshop };
}

test("a client taken from the list of a person is taken from every application", async t => {
  const { store, save, person, listed, bakery, workshop } = await company(t);
  const places = [["clientes", "leer"], ["anuncios", "leer"], ["anuncios", "editar"], ["crm", "leer"], ["plane", "leer"], ["plane", "editar"]];
  assert.equal((await save(LUIS, places.map(([app, action]) => person(app, action, [bakery, workshop])))).status, 200);
  assert.equal((await save(LUIS, [person("clientes", "leer", [workshop])])).status, 200);

  const left = [];
  if ((await listed(MARTA)).includes(bakery)) left.push("the list «Clientes»");
  for (const [app, action] of places) if ((await store.check(MARTA, app, action, bakery)).permitido) left.push(`${app}:${action}`);
  assert.deepEqual(left, [], "Marta still has the bakery here");
});

test("a client taken away in every application does not come back with a change of the role", async t => {
  const { store, save, person, listed, bakery, workshop } = await company(t);
  const role = (app, clients) => ({ kind: "rol", role: "paid", app, action: "leer", clients });
  assert.equal((await save(LUIS, [role("clientes", "*"), role("anuncios", "*")])).status, 200);
  // Today «all but one» can only be written as the list of the others, and only for the applications there are now.
  assert.equal((await save(LUIS, [person("clientes", "leer", [workshop]), person("anuncios", "leer", [workshop])])).status, 200);
  assert.deepEqual(await listed(MARTA), [workshop], "Marta has lost the bakery");

  // Weeks later the whole role is given another application.
  assert.equal((await save(LUIS, [role("crm", "*")])).status, 200);
  assert.equal((await store.check(MARTA, "crm", "leer", bakery)).permitido, false, "nobody gave the bakery back to Marta");
});

test("an administrator who is not an owner cannot give a client back to themselves", async t => {
  const { store, save, bakery } = await company(t);
  assert.equal((await store.check(NORA, "anuncios", "leer", bakery)).permitido, false);
  const answer = await save(NORA, [{ kind: "rol", role: "admin", app: "anuncios", action: "leer", clients: "*" }]);
  assert.deepEqual([answer.status, (await store.check(NORA, "anuncios", "leer", bakery)).permitido], [403, false]);
});
