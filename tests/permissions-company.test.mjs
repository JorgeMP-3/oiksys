import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { writeSite } from "../test-support/just-installed.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("only the installed company reader can check active IDs without a person", async t => {
  const dir = await tempDir(t, "company-permissions-");
  await writeSite(dir, { applications: ["adverts", "plane-tasks"], outside: {
    adverts: "https://graph.example.test", "plane-tasks": "https://plane.example.test/demo" } });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  const { createPermissionsService, parseServices, tokenHash, PermissionsStore } = await import("../src/permissions.mjs");
  const { ClientRegistry } = await import("../src/clients.mjs"), { RoleStore } = await import("../src/roles.mjs");
  const { MATRIX } = await import("../src/installation-roles.mjs");
  const { testDb } = await import("../test-support/pg.mjs");
  const db = await testDb(t), person = "00000000-0000-4000-8000-000000000001";
  const roles = new RoleStore(db, MATRIX, [person]);
  await roles.seen({ id: person, display_name: "Marta", is_guest: false });
  const registry = new ClientRegistry(db), yes = async () => true;
  const bakery = await registry.create(person, { name: "Obrador Lumbre" }, yes);
  const old = await registry.create(person, { name: "Cerrado" }, yes);
  await registry.update(person, old.id, { state: "archived", version: old.version }, yes);
  const names = ["adverts", "plane-tasks", "other"];
  const keys = Object.fromEntries(names.map(name => [name, randomBytes(32).toString("hex")]));
  const services = parseServices(JSON.stringify(Object.fromEntries(names.map(name =>
    [name, { apps: [name === "other" ? "*" : name], token_sha256: tokenHash(keys[name]) }]))));
  const service = createPermissionsService({ services, store: new PermissionsStore(db, MATRIX, roles), isProxy: async () => true });
  const server = createServer(service).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const get = (path, name = "adverts") => fetch("http://127.0.0.1:" + server.address().port + "/internal/permisos/v1/" + path,
    { headers: { authorization: "Bearer " + keys[name] } });
  const list = "clientes?app=adverts&con=activos";
  assert.deepEqual(await (await get(list)).json(), { schema_version: "oiksys.permisos.v1", app: "adverts", clientes: [bakery.id] });
  assert.equal((await get(list, "other")).status, 403);
  assert.equal((await get(list.replace("adverts", "plane-tasks"), "plane-tasks")).status, 403);
  assert.equal((await get("clientes?app=adverts&accion=leer&con=proyectos&persona=" + person)).status, 403);
  // An application asks for itself whether there is somebody else, and here there is one person.
  const alone = await get("clientes?app=adverts&accion=leer&con=otros&persona=" + person);
  assert.deepEqual([alone.status, (await alone.json()).otros], [200, []]);
  assert.equal((await get("clientes?app=adverts&accion=leer&con=otros&persona=" + person, "other")).status, 403);
  const said = await (await get("personas/" + person)).json();
  assert.equal(said.user_id, person);
  assert.ok(!("name" in said) && !("agents_generation" in said));
  for (const extra of ["&accion=leer", "&app=adverts", "&persona=" + person]) assert.equal((await get(list + extra)).status, 400);
});
