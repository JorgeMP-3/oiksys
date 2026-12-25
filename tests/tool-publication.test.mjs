import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { lstat, mkdir, readdir, readFile, readlink, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { startExample } from "../deploy/example/server.mjs";
import { publish } from "../deploy/herramientas/publish.mjs";
import { RegistroHerramientas } from "../src/herramientas.mjs";
import { OWNER } from "../test-support/herramientas.mjs";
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
  await assert.rejects(cli("update", id, src, first), /invalid_build/);
  await save("1.1.0", '<script type="module" src="/m/libreta/assets/main.js"></script>');
  await assert.rejects(review(src), /missing_asset/);
  await assert.rejects(cli("update", id, src, first), /missing_asset/);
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
  await assert.rejects(cli("withdraw", id), /tool_identity_mismatch/);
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
  const save = await source(src), db = await testDb(t), reader = new RegistroHerramientas({ db, dir: root });
  const first = { command: "publish", source: src };
  await save("1.0.0", "Primera");
  first.digest = await review(src);
  const fail = (operation, after) => publish({ db: interrupted(db, after), root }, operation);
  await assert.rejects(fail(first), /before_commit/);
  assert.deepEqual(await reader.publicadas(), []);
  assert.deepEqual(await readdir(root), []);
  assert.deepEqual(await db.query("SELECT id FROM tool_registry"), []);
  await assert.rejects(fail(first, true), /after_commit/);
  assert.deepEqual(await reader.publicadas(), []);
  const [{ id }] = await db.query("SELECT id FROM tool_registry");
  assert.equal((await publish({ db, root }, first)).id, id);
  await db.run("INSERT INTO permisos_herramientas_rol VALUES ('paid',$1,true,'admin',0)", [id]);
  await save("1.1.0", "Segunda");
  const next = { command: "update", source: src, id, digest: await review(src) };
  const stillWorking = async () => {
    assert.equal(await readlink(join(root, "libreta", "actual")), "1.0.0");
    assert.equal(String((await reader.fichero("libreta", "index.html")).datos), "Primera");
    assert.equal((await reader.activa("libreta")).manifiesto.id, id);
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
  assert.equal(String((await reader.fichero("libreta", "index.html")).datos), "Segunda");
  assert.deepEqual(await db.query("SELECT permitido FROM permisos_herramientas_rol WHERE herramienta=$1", [id]), [{ permitido: true }]);
  await save("1.0.0", "Primera");
  await publish({ db, root }, { ...first, command: "update", id });
  await stillWorking();
  await assert.rejects(fail({ command: "withdraw", id }, true), /after_commit/);
  assert.deepEqual(await reader.publicadas(), []);
  assert.deepEqual(await readdir(root), [".retired-" + id]);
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
