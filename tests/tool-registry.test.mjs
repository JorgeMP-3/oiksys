import { test } from "node:test";
import assert from "node:assert/strict";
import { ToolRegistry } from "../src/tool-registry.mjs";
import { migrationsFrom } from "../test-support/migrations.mjs";
import { testDb } from "../test-support/pg.mjs";

const bundle = { name: "example-tool", title: "Example", version: "1.0.0", digest: "a".repeat(64) };

test("identity remains stable through a rename; retirement and name reuse never transfer grants", async t => {
  const db = await testDb(t), registry = new ToolRegistry(db);
  const id = await registry.register(bundle);
  await db.run("INSERT INTO permisos_herramientas_rol VALUES ('paid',$1,true,'admin',0)", [id]);
  await assert.rejects(registry.register(bundle));
  await assert.rejects(registry.rename(id, bundle.name, "anuncios"), /invalid_tool_name/);
  assert.equal(await registry.rename(id, bundle.name, "renamed-tool"), 1);
  assert.equal(await registry.resolve(bundle.name, bundle.version, bundle.digest), null);
  await registry.register({ ...bundle, id, name: "renamed-tool", version: "2.0.0" });
  assert.equal(await registry.resolve("renamed-tool", "2.0.0", bundle.digest), id);
  assert.equal(await registry.retire(id), 1);
  assert.equal(await registry.resolve("renamed-tool", "2.0.0", bundle.digest), null);
  const next = await registry.register(bundle);
  assert.notEqual(next, id);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol WHERE herramienta=$1", [next]))[0].n, 0);
});

test("registration failure rolls back the identity and unverified grants stay orphaned", async t => {
  const db = await testDb(t), registry = new ToolRegistry(db);
  await db.run("INSERT INTO legacy_tool_role_grants VALUES ('paid',$1,true,'admin',0)", [bundle.name]);
  const id = await registry.register(bundle);
  await assert.rejects(registry.register({ ...bundle, id, digest: "b".repeat(64) }));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol"))[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM legacy_tool_role_grants"))[0].n, 1);
  await registry.linkLegacy(id, bundle.name);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol"))[0].n, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM legacy_tool_role_grants"))[0].n, 0);
});

test("a failure after identity insertion leaves no identity or usable bundle", async t => {
  const db = await testDb(t), registry = new ToolRegistry(db);
  await db.query("CREATE FUNCTION reject_test_bundle() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END $$");
  await db.query("CREATE TRIGGER reject_test_bundle BEFORE INSERT ON tool_bundles FOR EACH ROW EXECUTE FUNCTION reject_test_bundle()");
  await assert.rejects(registry.register(bundle), /synthetic failure/);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM tool_registry"))[0].n, 0);
  assert.equal(await registry.resolve(bundle.name, bundle.version, bundle.digest), null);
});

test("concurrent first registrations for one name produce exactly one identity", { skip: !process.env.OIKSYS_TEST_PG_URL && "requires real Postgres" }, async t => {
  const db = await testDb(t), registry = new ToolRegistry(db);
  const attempts = await Promise.allSettled([registry.register(bundle), registry.register(bundle)]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM tool_registry"))[0].n, 1);
});

test("a reused name and version cannot keep an old browser relay authorized", async () => {
  const { createRelay } = await import("../public/herramientas/rele.js");
  const oldId = "11111111-1111-4111-8111-111111111111", newId = "22222222-2222-4222-8222-222222222222";
  const config = { id: oldId, nombre: "example-tool", version: "1.0.0", capacidades: { "example.read": { ruta: "/api/example/v1/items", query: [], patrones: {} } } };
  let calls = 0;
  const relay = createRelay(config, { origin: "https://example.invalid", fetchImpl: async () => {
    calls++; return Response.json({ id: newId, nombre: config.nombre, version: config.version });
  } });
  const result = await relay.attend({ v: 1, id: "request", capacidad: "example.read" });
  assert.equal(result.code, "caja_desactualizada");
  assert.equal(calls, 1);
});

test("schema 20 grants become visible orphans until a verified link moves them", async t => {
  const { available, migrate, splitStatements } = await import("../src/db.mjs");
  const { readFile } = await import("node:fs/promises");
  const db = await testDb(t, { empty: true });
  await db.query("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  for (const migration of (await available()).filter(item => item.version <= 20)) {
    const sql = await readFile(new URL(`../src/migrations/${migration.name}`, import.meta.url), "utf8");
    for (const statement of splitStatements(sql)) await db.query(statement);
    await db.run("INSERT INTO schema_migrations (version,name) VALUES ($1,$2)", [migration.version, migration.name]);
  }
  await db.run("INSERT INTO permisos_herramientas_rol VALUES ('paid',$1,true,'admin',0)", [bundle.name]);
  await db.run("INSERT INTO permisos_herramientas_persona VALUES ('person',$1,false,'admin',0)", [bundle.name]);
  assert.deepEqual(await migrate(db), await migrationsFrom(21));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol"))[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM legacy_tool_role_grants"))[0].n, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM legacy_tool_person_grants"))[0].n, 1);
  const registry = new ToolRegistry(db), id = await registry.register(bundle);
  await registry.linkLegacy(id, bundle.name);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol WHERE herramienta=$1", [id]))[0].n, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_persona WHERE herramienta=$1", [id]))[0].n, 1);
});

test("legacy linking refuses a reviewed bundle unless it is the active publication", { skip: !process.env.OIKSYS_TEST_PG_URL && "requires real Postgres" }, async t => {
  const { spawnSync } = await import("node:child_process");
  const { join } = await import("node:path");
  const { writeFile } = await import("node:fs/promises");
  const { tempDir } = await import("../test-support/tmp.mjs");
  const { toolManifest, publishTool, activateVersion } = await import("../test-support/tools.mjs");
  const { bundleDigest } = await import("../src/tool-registry.mjs");
  const db = await testDb(t), root = await tempDir(t, "tool-legacy-active-"), passwordFile = join(root, "password");
  const pg = new URL(process.env.OIKSYS_TEST_PG_URL), [{ name }] = await db.query("SELECT current_database() AS name");
  await writeFile(passwordFile, decodeURIComponent(pg.password), { mode: 0o600 });
  const first = toolManifest("example-tool", { version: "1.0.0" }), second = toolManifest("example-tool", { version: "2.0.0" });
  const path = await publishTool(root, first);
  await publishTool(root, second);
  const registry = new ToolRegistry(db), id = await registry.register({ name: first.nombre, title: first.titulo, version: first.version, digest: await bundleDigest(path) });
  await db.run("INSERT INTO legacy_tool_role_grants VALUES ('paid',$1,true,'admin',0)", [first.nombre]);
  const env = { ...process.env, OIKSYS_BFF_HERRAMIENTAS_DIR: root, OIKSYS_PG_HOST: pg.hostname, OIKSYS_PG_PORT: pg.port,
    OIKSYS_PG_DATABASE: name, OIKSYS_PG_USER: pg.username, OIKSYS_PG_PASSWORD_FILE: passwordFile };
  const run = () => spawnSync(process.execPath, ["src/tool-registry-cli.mjs", "link-legacy", first.nombre, first.version, id], { env, encoding: "utf8" });
  assert.notEqual(run().status, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol"))[0].n, 0);
  await activateVersion(root, first.nombre, first.version);
  const result = run(); assert.equal(result.status, 0, result.stderr);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_herramientas_rol"))[0].n, 1);
});

test("the command of the registry does not take another list of clients for a tool that already has one", { skip: !process.env.OIKSYS_TEST_PG_URL && "requires real Postgres" }, async t => {
  const { spawnSync } = await import("node:child_process");
  const { join } = await import("node:path");
  const { writeFile } = await import("node:fs/promises");
  const { tempDir } = await import("../test-support/tmp.mjs");
  const { toolManifest, publishTool } = await import("../test-support/tools.mjs");
  const db = await testDb(t), root = await tempDir(t, "tool-lists-"), passwordFile = join(root, "password");
  const pg = new URL(process.env.OIKSYS_TEST_PG_URL), [{ name }] = await db.query("SELECT current_database() AS name");
  await writeFile(passwordFile, decodeURIComponent(pg.password), { mode: 0o600 });
  const env = { ...process.env, OIKSYS_BFF_HERRAMIENTAS_DIR: root, OIKSYS_BFF_HERRAMIENTAS_B2: "1", OIKSYS_PG_HOST: pg.hostname, OIKSYS_PG_PORT: pg.port,
    OIKSYS_PG_DATABASE: name, OIKSYS_PG_USER: pg.username, OIKSYS_PG_PASSWORD_FILE: passwordFile };
  const register = async (version, list, id = "") => {
    await publishTool(root, toolManifest("libreta", { version, tipo: "modulo-completo", servidor: { memoria_mb: 64 },
      datos_propios: { base: "postgres", que: "Notas", datos_personales: false, retencion_dias: 30, alcance: "cliente", clientes_de: list } }));
    return spawnSync(process.execPath, ["src/tool-registry-cli.mjs", "register", "libreta", version, id], { env, encoding: "utf8" });
  };
  const first = await register("1.0.0", "anuncios"), id = first.stdout.trim();
  assert.equal(first.status, 0, first.stderr);
  assert.match((await register("1.1.0", "clientes", id)).stderr, /client_list_changed/);
  assert.equal((await register("1.2.0", "anuncios", id)).stdout.trim(), id);
  assert.deepEqual((await db.query("SELECT version FROM tool_bundles ORDER BY version")).map(row => row.version), ["1.0.0", "1.2.0"]);
});
