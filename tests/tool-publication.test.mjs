import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { startExample } from "../deploy/example/server.mjs";
import { stageBundle } from "../deploy/herramientas/bundle.mjs";
import { publish } from "../deploy/herramientas/publish.mjs";
import { PublishedTools } from "../src/tools.mjs";
import { ToolRegistry, bundleDigest } from "../src/tool-registry.mjs";
import { OWNER, publishTool, toolManifest } from "../test-support/tools.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

async function review(src) {
  const { stdout } = await promisify(execFile)(process.execPath, ["deploy/herramientas/tool.mjs", "check", src]);
  return JSON.parse(stdout).digest;
}

async function source(src) {
  const manifest = JSON.parse(await readFile("example/oiksys-modulo.json"));
  Object.assign(manifest, { nombre: "libreta", titulo: "Libreta", ruta: "/m/libreta/", capacidades: [], permisos: [] });
  const dist = join(src, "dist");
  await mkdir(dist, { recursive: true });
  return async (version, html) => {
    await writeFile(join(src, "oiksys-modulo.json"), JSON.stringify({ ...manifest, version }));
    await writeFile(join(dist, "index.html"), html);
  };
}

test("the administrator publishes, updates and retires a reviewed build in a running portal", { timeout: 120000 }, async t => {
  const directory = await tempDir(t, "publish-"), src = join(directory, "tool");
  const portal = await startExample({ port: 0, adminDir: directory, person: OWNER });
  t.after(() => portal.close());
  const cli = async (...args) => {
    const { stdout } = await promisify(execFile)(process.execPath, ["deploy/herramientas/tool.mjs", ...args, "--example"],
      { env: { ...process.env, OIKSYS_EXAMPLE_ADMIN_DIR: directory } });
    return JSON.parse(stdout);
  };
  const save = await source(src), dist = join(src, "dist");
  const login = await fetch(portal.address + "/__entrar?quien=dueno", { redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const get = path => fetch(portal.address + path, { headers: { cookie }, redirect: "manual" });
  const document = () => fetch(portal.address + "/m/libreta/index.html", {
    headers: { cookie, "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" },
  });
  await save("1.0.0", "<p>Primera</p>");
  const first = await review(src);
  assert.match(first, /^[a-f0-9]{64}$/);
  await assert.rejects(cli("publish", src), /usage/);
  await assert.rejects(cli("publish", src, "bad"), /invalid_review_digest/);
  await symlink("../oiksys-modulo.json", join(dist, "copy.json"));
  await assert.rejects(cli("publish", src, first), /invalid_bundle_entry/);
  await unlink(join(dist, "copy.json"));
  await save("1.0.0", "<p>Otra</p>");
  await assert.rejects(cli("publish", src, first), /review_digest_mismatch/);
  await save("1.0.0", "<p>Primera</p>");
  const { id } = await cli("publish", src, first);
  assert.equal((await document()).status, 404);
  await assert.rejects(cli("publish", src, first), /name_in_use/);
  const admin = "/api/admin/permisos";
  const { csrf_token } = await (await get("/auth/session")).json();
  const { version, herramientas } = await (await get(admin)).json();
  assert.equal(herramientas.find(tool => tool.nombre === "libreta").id, id);
  const grant = await fetch(portal.address + admin, { method: "PUT",
    headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token },
    body: JSON.stringify({ version, changes: [{ kind: "persona", user_id: OWNER, herramienta: id, action: "usar", permitido: true }] }) });
  assert.equal(grant.status, 200);
  assert.match(await (await document()).text(), /Primera/);
  await save("1.0.0", "<p>Otra</p>");
  await assert.rejects(cli("update", id, src, await review(src)), /tool_bundle_collision/);
  await save("1.1.0", "<script>bad()</script>");
  await assert.rejects(cli("update", id, src, first), /invalid_build: index\.html/);
  await save("1.1.0", '<script type="module" src="/m/libreta/assets/main.js"></script>');
  await assert.rejects(review(src), /missing_asset: index\.html/);
  await assert.rejects(cli("update", id, src, first), /missing_asset: index\.html/);
  await save("1.1.0", "<p>Primera</p>");
  await assert.rejects(cli("update", id, src, first), /review_digest_mismatch/);
  await save("1.1.0", "<p>Segunda</p>");
  const next = await review(src);
  await save("1.1.0", "<p>Primera</p>");
  await assert.rejects(cli("update", id, src, next), /review_digest_mismatch/);
  assert.match(await (await document()).text(), /Primera/);
  await save("1.1.0", "<p>Segunda</p>");
  assert.equal((await cli("update", id, src, next)).id, id);
  assert.match(await (await document()).text(), /Segunda/);
  await cli("withdraw", id);
  assert.equal((await document()).status, 404);
  const second = await cli("publish", src, next);
  assert.notEqual(second.id, id);
  assert.deepEqual(await cli("withdraw", id), { id, name: "libreta", state: "retired" });
  assert.equal((await document()).status, 404);
});

// Simulate both sides of a lost COMMIT reply. The registry lock is real, including
// on PostgreSQL, and a rejection inside the callback rolls back the transaction.
function interrupted(db, afterCommit = false) {
  let interrupted = false;
  return { ...db, async tx(callback) {
    if (interrupted) return db.tx(callback);
    interrupted = true;
    await db.tx(async tx => {
      await callback(tx);
      if (!afterCommit) throw new Error("before_commit");
    });
    throw new Error("after_commit");
  } };
}

test("a failed commit can be retried without losing the active version, identity or grant", async t => {
  const root = await tempDir(t, "registered-"), src = await tempDir(t, "review-");
  const save = await source(src), db = await testDb(t), reader = new PublishedTools({ db, dir: root });
  const first = { command: "publish", source: src };
  await save("1.0.0", "Primera");
  first.digest = await review(src);
  const fail = (operation, after) => publish({ db: interrupted(db, after), root }, operation);
  await assert.rejects(fail(first), /before_commit/);
  assert.deepEqual(await reader.published(), []);
  assert.deepEqual(await readdir(root), []);
  assert.deepEqual(await db.query("SELECT id FROM tool_registry"), []);
  await assert.rejects(fail(first, true), /after_commit/);
  assert.deepEqual(await reader.published(), []);
  const [{ id }] = await db.query("SELECT id FROM tool_registry");
  assert.equal((await publish({ db, root }, first)).id, id);
  await db.run("INSERT INTO permisos_herramientas_rol VALUES ('paid',$1,true,'admin',0)", [id]);
  await save("1.1.0", "Segunda");
  const next = { command: "update", source: src, id, digest: await review(src) };
  const stillWorking = async () => {
    assert.equal(await readlink(join(root, "libreta", "actual")), "1.0.0");
    assert.equal(String((await reader.file("libreta", "index.html")).data), "Primera");
    assert.equal((await reader.active("libreta")).manifest.id, id);
  };
  await assert.rejects(fail(next), /before_commit/);
  await stillWorking();
  await assert.rejects(fail(next, true), /after_commit/);
  await stillWorking();
  // A collision on disk after registration must leave the active link alone.
  const conflict = join(root, "libreta", "1.1.0");
  await mkdir(conflict);
  await assert.rejects(publish({ db, root }, next), /tool_bundle_collision/);
  await stillWorking();
  await rmdir(conflict);
  await assert.rejects(fail({ command: "withdraw", id }), /before_commit/);
  await stillWorking();
  assert.equal((await publish({ db, root }, next)).id, id);
  assert.equal(String((await reader.file("libreta", "index.html")).data), "Segunda");
  assert.deepEqual(await db.query("SELECT permitido FROM permisos_herramientas_rol WHERE herramienta=$1", [id]), [{ permitido: true }]);
  await save("1.0.0", "Primera");
  await publish({ db, root }, { ...first, command: "update", id });
  await stillWorking();
  await assert.rejects(fail({ command: "withdraw", id }, true), /after_commit/);
  assert.deepEqual(await reader.published(), []);
  assert.deepEqual(await readdir(root), [".retired-" + id]);
});

test("a published tool with rows of clients keeps the list of clients that decides who sees them", async t => {
  const root = await tempDir(t, "scope-"), src = await tempDir(t, "review-"), db = await testDb(t), save = await source(src), file = join(src, "oiksys-modulo.json");
  const version = async (number, list) => {
    await save(number, number);
    const manifest = JSON.parse(await readFile(file)), rows = { base: "postgres", que: "Notas", datos_personales: false, retencion_dias: 30, alcance: list ? "cliente" : "persona", ...(list ? { clientes_de: list } : {}) };
    await writeFile(file, JSON.stringify({ ...manifest, tipo: "modulo-completo", datos_propios: rows, servidor: { memoria_mb: 64 } }));
    const staged = await stageBundle(root, src, true); await staged.cleanup();
    return { source: src, digest: staged.digest };
  };
  const live = async () => (await new PublishedTools({ db, dir: root, b2: true }).active("libreta")).manifest;
  const { id } = await publish({ db, root, b2: true }, { command: "publish", ...await version("1.0.0", "anuncios") });
  const update = async (...what) => publish({ db, root, b2: true }, { command: "update", id, ...await version(...what) });
  await assert.rejects(update("1.1.0", "clientes"), /client_list_changed/);
  assert.deepEqual([(await live()).version, (await live()).datos_propios.clientes_de], ["1.0.0", "anuncios"], "it goes on as it was");
  await update("1.1.0", "anuncios");
  assert.equal((await live()).version, "1.1.0");
  // Without a list in between, the rows of before are still there.
  await update("1.2.0");
  await assert.rejects(update("1.3.0", "clientes"), /client_list_changed/);
  assert.deepEqual([(await live()).version, (await live()).datos_propios.alcance], ["1.2.0", "persona"]);
  // Back to the first one, and on from there.
  await update("1.0.0", "anuncios");
  await assert.rejects(update("1.3.0", "clientes"), /client_list_changed/);
  await update("1.2.0");
  await update("1.4.0", "anuncios");
  // An earlier version that cannot be read may have had another list. It is only asked when the one in use has none.
  const earlier = join(root, "libreta", "1.1.0");
  await writeFile(join(earlier, "index.html"), "Another");
  await update("1.5.0", "anuncios");
  await update("1.6.0");
  await assert.rejects(update("1.7.0", "anuncios"), /^Error: earlier_version_unreadable: 1\.1\.0$/);
  await assert.rejects(update("1.7.0", "clientes"), /client_list_changed/);
  await rename(earlier, join(root, "elsewhere"));
  await assert.rejects(update("1.7.0", "anuncios"), /earlier_version_unreadable/);
  // The same build brings it back.
  await update("1.1.0", "anuncios");
  await update("1.6.0");
  await update("1.7.0", "anuncios");
  assert.equal((await live()).version, "1.7.0");
  // Withdrawn and published again it is another tool: a new UUID, and the rows belong to the one of before.
  await publish({ db, root, b2: true }, { command: "withdraw", id });
  assert.notEqual((await publish({ db, root, b2: true }, { command: "publish", ...await version("1.8.0", "clientes") })).id, id);
});

test("a tool keeps its list of clients under another name too", async t => {
  const root = await tempDir(t, "renamed-"), db = await testDb(t), registry = new ToolRegistry(db);
  const add = async (name, version, list, id = null) => {
    const manifest = toolManifest(name, { version, tipo: "modulo-completo", datos_propios: { alcance: "cliente", clientes_de: list } });
    if (id) await registry.checkClientList(db, root, id, manifest);
    return registry.register({ id, name, title: manifest.titulo, version, digest: await bundleDigest(await publishTool(root, manifest)) });
  };
  const id = await add("libreta", "1.0.0", "anuncios");
  await registry.rename(id, "libreta", "cuaderno");
  await assert.rejects(add("cuaderno", "1.0.0", "clientes", id), /client_list_changed/);
  assert.equal(await add("cuaderno", "1.0.0", "anuncios", id), id);
});

test("withdrawal can be repeated after a lost reply and an unavailable database", async t => {
  const root = await tempDir(t, "withdraw-"), src = await tempDir(t, "review-"), db = await testDb(t);
  const save = await source(src);
  await save("1.0.0", "Primera");
  const first = { command: "publish", source: src, digest: await review(src) };
  const { id } = await publish({ db, root }, first);
  const reader = new PublishedTools({ db, dir: root });
  const operation = { command: "withdraw", id };
  const down = { ...db, async tx(callback) {
    await db.tx(callback);
    this.tx = async () => { throw new Error("offline"); };
    throw new Error("lost_reply");
  } };
  await assert.rejects(publish({ db: down, root }, operation), /lost_reply/);
  assert.deepEqual(await reader.published(), []);
  const archive = join(root, ".retired-" + id);
  assert.equal(await readlink(join(root, "libreta", "actual")), "1.0.0");
  const page = join(root, "libreta", "1.0.0", "index.html");
  await writeFile(page, "Unrelated");
  await assert.rejects(publish({ db, root }, operation), /tool_identity_mismatch/);
  assert.equal(await readFile(page, "utf8"), "Unrelated");
  await writeFile(page, "Primera");
  assert.equal((await publish({ db, root }, operation)).state, "retired");
  assert.equal(await readlink(join(archive, "actual")), "1.0.0");
  assert.equal((await publish({ db, root }, operation)).state, "retired");
  const replacement = await publish({ db, root }, first);
  assert.notEqual(replacement.id, id);
  assert.equal((await publish({ db, root }, operation)).state, "retired");
  assert.equal((await reader.active("libreta")).manifest.id, replacement.id);
  // Without an archive the old UUID cannot claim the new publication, even with identical bytes.
  await rename(archive, join(root, "backup"));
  await assert.rejects(publish({ db, root }, operation), /tool_identity_mismatch/);
  assert.equal((await reader.active("libreta")).manifest.id, replacement.id);
});

test("the next publication cleans up after a publisher killed before commit", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "requires PostgreSQL shared with a child process",
}, async t => {
  const root = await tempDir(t, "killed-"), src = await tempDir(t, "review-"), db = await testDb(t);
  const save = await source(src);
  await save("1.0.0", "Primera");
  const first = { command: "publish", source: src, digest: await review(src) };
  const [{ name }] = await db.query("SELECT current_database() AS name");
  await assert.rejects(promisify(execFile)(process.execPath, ["--input-type=module", "-e", `
    import postgres from "postgres";
    import { fromPostgres } from "./src/db.mjs";
    import { publish } from "./deploy/herramientas/publish.mjs";
    const [name, root, operation] = process.argv.slice(1);
    const url = new URL(process.env.OIKSYS_TEST_PG_URL);
    url.pathname = "/" + name;
    const connection = fromPostgres(postgres(url.href));
    const db = { ...connection, tx: callback => connection.tx(async tx => {
      await callback(tx);
      process.kill(process.pid, "SIGKILL");
    }) };
    await publish({ db, root }, JSON.parse(operation));
  `, name, root, JSON.stringify(first)], { timeout: 30000 }), { signal: "SIGKILL" });
  assert.ok((await readdir(root)).some(name => name.startsWith(".incoming-")));
  assert.ok((await readdir(root)).some(name => name.startsWith(".pending-")));
  await publish({ db, root }, first);
  assert.deepEqual(await readdir(root), ["libreta"]);
});

test("another publisher between registration and activation cannot break a reviewed publication", async t => {
  const root = await tempDir(t, "concurrent-"), src = await tempDir(t, "review-"), db = await testDb(t);
  const save = await source(src);
  await save("1.0.0", "Primera");
  const first = { command: "publish", source: src, digest: await review(src) };
  const interleaved = { ...db, async tx(callback) {
    const result = await db.tx(callback);
    this.tx = db.tx;
    await assert.rejects(publish({ db, root }, { ...first, digest: "a".repeat(64) }), /review_digest_mismatch/);
    return result;
  } };
  const { id } = await publish({ db: interleaved, root }, first);
  assert.deepEqual(await readdir(root), ["libreta"]);
  assert.equal((await new PublishedTools({ db, dir: root }).active("libreta")).manifest.id, id);
});

test("an interrupted cleanup cannot activate part of an update or cost the old version its grants", async t => {
  const root = await tempDir(t, "partial-"), src = await tempDir(t, "review-"), db = await testDb(t);
  const save = await source(src), reader = new PublishedTools({ db, dir: root });
  await save("1.0.0", "Primera");
  const { id } = await publish({ db, root }, { command: "publish", source: src, digest: await review(src) });
  await db.run("INSERT INTO permisos_herramientas_rol VALUES ('paid',$1,true,'admin',0)", [id]);
  await save("1.1.0", "Segunda");
  const update = { command: "update", id, source: src, digest: await review(src) };
  const interleaved = changeSource => ({ ...db, async tx(callback) {
    const result = await db.tx(callback);
    this.tx = db.tx;
    const stage = (await readdir(root)).find(name => name.startsWith(".incoming-"));
    await unlink(join(root, stage, "dist/index.html"));
    if (changeSource) await save("1.1.0", "Otra");
    return result;
  } });
  await assert.rejects(publish({ db: interleaved(true), root }, update), /review_digest_mismatch/);
  assert.equal(String((await reader.file("libreta", "index.html")).data), "Primera");
  await save("1.1.0", "Segunda");
  assert.equal((await publish({ db: interleaved(false), root }, update)).id, id);
  assert.equal(String((await reader.file("libreta", "index.html")).data), "Segunda");
  assert.equal((await reader.active("libreta")).manifest.id, id);
  assert.deepEqual(await db.query("SELECT permitido FROM permisos_herramientas_rol WHERE herramienta=$1", [id]), [{ permitido: true }]);
  assert.deepEqual(await readdir(root), ["libreta"]);
});

test("a later publication collects abandoned staging directories and keeps resumable registrations", async t => {
  const root = await tempDir(t, "cleanup-"), src = await tempDir(t, "review-"), db = await testDb(t);
  const save = await source(src);
  await save("1.0.0", "Primera");
  const first = { command: "publish", source: src, digest: await review(src) };
  await assert.rejects(publish({ db: interrupted(db, true), root }, first), /after_commit/);
  const [{ id }] = await db.query("SELECT id FROM tool_registry");
  // On abrupt process exit the staging copy can be partial and the first registration can roll back.
  const abandoned = await mkdtemp(join(root, ".incoming-"));
  await mkdir(join(abandoned, "dist"));
  await writeFile(join(abandoned, "dist/index.html"), "partial");
  await mkdir(join(root, ".pending-" + randomUUID()));
  const other = ".pending-" + randomUUID();
  await mkdir(join(root, other));
  await writeFile(join(root, other, "keep"), "unknown");
  await symlink(src, join(root, ".incoming-ABC123"));
  await mkdir(join(root, ".incoming-unrelated"));
  assert.equal((await publish({ db, root }, first)).id, id);
  assert.deepEqual((await readdir(root)).sort(), [".incoming-ABC123", ".incoming-unrelated", other, "libreta"]);
  assert.equal(await review(src), first.digest);
});

test("check and publish resolve imports from the importing script without running it", async t => {
  const src = await tempDir(t, "imports-"), root = await tempDir(t, "publish-"), db = await testDb(t);
  const save = await source(src), assets = join(src, "dist/assets");
  await save("1.0.0", '<script type="module" src="./assets/main.js"></script>');
  await mkdir(assets);
  await writeFile(join(assets, "main.js"), 'import "./other.js?v=1"; throw new Error("never executed");');
  const script = join(assets, "other.js");
  for (const code of ['import "./missing.js";', 'import { x } from "./missing.js";',
    'export * from "./missing.js";', 'import( /* chunk */ "./missing.js");', 'import(`./missing.js`);']) {
    await writeFile(script, code);
    await assert.rejects(review(src), /missing_asset: assets\/other\.js/);
    await assert.rejects(publish({ db, root }, { command: "publish", source: src, digest: "a".repeat(64) }), /missing_asset: assets\/other\.js/);
  }
  await writeFile(script, [
    'import "/m/libreta/assets/main.js#cycle";',
    'export { x } from "../shared.js";',
    'import("./main.js");',
    '// import "./missing.js";',
    'const note = "import \'./missing.js\'";',
  ].join("\n"));
  await writeFile(join(src, "dist/shared.js"), "export const x = 1;");
  const digest = await review(src);
  assert.equal((await publish({ db, root }, { command: "publish", source: src, digest })).digest, digest);
});

test("check accepts long comma expressions and identifies the script that fails", async t => {
  const src = await tempDir(t, "scripts-"), save = await source(src);
  await save("1.0.0", '<script type="module" src="./assets/main.js"></script>');
  await mkdir(join(src, "dist/assets"));
  const script = join(src, "dist/assets/main.js");
  const calls = "f(),".repeat(10000);
  await writeFile(script, calls + "f();");
  assert.match(await review(src), /^[a-f0-9]{64}$/);
  await writeFile(script, calls + 'import("./missing.js");');
  await assert.rejects(review(src), /missing_asset: assets\/main\.js/);
  await writeFile(script, 'import "https://cdn.example/other.js";');
  await assert.rejects(review(src), /invalid_build: assets\/main\.js/);
});

test("strict publisher umask does not limit the portal reader", async t => {
  const root = await tempDir(t, "modes-"), src = await tempDir(t, "build-");
  const save = await source(src), db = await testDb(t);
  await save("1.0.0", '<script src="./assets/main.js?v=1"></script>');
  await mkdir(join(src, "dist/assets"));
  await writeFile(join(src, "dist/assets/main.js"), "export {};");
  const digest = await review(src);
  const previous = process.umask(0o077);
  try { await publish({ db, root }, { command: "publish", source: src, digest }); }
  finally { process.umask(previous); }
  const folder = join(root, "libreta"), version = join(folder, "1.0.0");
  for (const dir of [folder, version, join(version, "assets")]) assert.equal((await lstat(dir)).mode & 0o777, 0o755);
  for (const file of ["oiksys-modulo.json", "index.html", "assets/main.js"])
    assert.equal((await lstat(join(version, file))).mode & 0o777, 0o644);
});
