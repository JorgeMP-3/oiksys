import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, readFile, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { startExample } from "../deploy/example/server.mjs";
import { OWNER } from "../test-support/herramientas.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("the administrator publishes, updates and retires a reviewed build in a running portal", { timeout: 120000 }, async t => {
  const directory = await tempDir(t, "publish-"), src = join(directory, "tool");
  const portal = await startExample({ port: 0, adminDir: directory, person: OWNER });
  t.after(() => portal.close());
  const cli = async (...args) => {
    const { stdout } = await promisify(execFile)(process.execPath, ["deploy/herramientas/tool.mjs", ...args, "--example"],
      { env: { ...process.env, OIKSYS_EXAMPLE_ADMIN_DIR: directory } });
    return JSON.parse(stdout);
  };
  const manifest = JSON.parse(await readFile("example/oiksys-modulo.json"));
  Object.assign(manifest, { nombre: "libreta", titulo: "Libreta", ruta: "/m/libreta/", capacidades: [], permisos: [] });
  const dist = join(src, "dist");
  await mkdir(dist, { recursive: true });
  const save = async (version, html) => {
    await writeFile(join(src, "oiksys-modulo.json"), JSON.stringify({ ...manifest, version }));
    await writeFile(join(dist, "index.html"), html);
  };
  const login = await fetch(portal.address + "/__entrar?quien=dueno", { redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const get = path => fetch(portal.address + path, { headers: { cookie }, redirect: "manual" });
  const document = () => fetch(portal.address + "/m/libreta/index.html", {
    headers: { cookie, "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" },
  });
  await save("1.0.0", "<p>Primera</p>");
  await symlink("../oiksys-modulo.json", join(dist, "copy.json"));
  await assert.rejects(cli("publish", src), /invalid_bundle_entry/);
  await unlink(join(dist, "copy.json"));
  const { id } = await cli("publish", src);
  assert.equal((await document()).status, 404);
  await assert.rejects(cli("publish", src), /name_in_use/);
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
  await assert.rejects(cli("update", id, src), /tool_bundle_collision/);
  await save("1.1.0", "<script>bad()</script>");
  await assert.rejects(cli("update", id, src), /invalid_build/);
  assert.match(await (await document()).text(), /Primera/);
  await save("1.1.0", "<p>Segunda</p>");
  assert.equal((await cli("update", id, src)).id, id);
  assert.match(await (await document()).text(), /Segunda/);
  await cli("withdraw", id);
  assert.equal((await document()).status, 404);
  const second = await cli("publish", src);
  assert.notEqual(second.id, id);
  await assert.rejects(cli("withdraw", id), /tool_identity_mismatch/);
  assert.equal((await document()).status, 404);
});
