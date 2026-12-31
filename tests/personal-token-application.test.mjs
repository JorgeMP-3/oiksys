// A personal token gives a pass for an installed application only if its person could get one with their session.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { wholeList } from "../test-support/whole-list.mjs";

test("a personal token gets no pass for an application the person may not use", async t => {
  const dir = await tempDir(t, "token-application-"), matrix = JSON.parse(await readFile("deploy/example/roles.json", "utf8"));
  await cp("deploy/example", dir, { recursive: true });
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...matrix, applications: { cita: { roles: ["admin"], agents: false } } }));
  await put(dir, "cita", { ...manifest, ruta: "/cita/", servidor: { salud: "/api/cita/salud", protegida: "/api/cita/v1/lista", timeout_s: 5 },
    interfaz: { menu: true } });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  t.after(() => { delete process.env.OIKSYS_INSTALLATION_DIR; });
  const { INSTALLED } = await import("../src/modules.mjs");
  assert.ok(INSTALLED.has("cita"));
  const { createBffServer } = await import("../src/server.mjs");
  const { NAME_READS } = await import("../src/my-team.mjs");
  const { createPersonalTokens } = await import("../src/personal-tokens.mjs");
  const { createIdentitySigner } = await import("../src/identity/jwt.mjs");
  const db = await testDb(t), now = Date.now(), person = "00000000-0000-4000-8000-000000000001", owner = "00000000-0000-4000-8000-000000000002";
  for (const id of [person, owner]) {
    await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [id]);
    await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Synthetic',false)", [id]);
    await db.run("INSERT INTO local_membership(user_id,member_type) VALUES ($1,'team')", [id]);
  }
  await db.run("UPDATE local_membership_mode SET mode='1' WHERE id=1");
  const token = await createPersonalTokens(db, () => now).create(person, {});
  const capability = { id: "cita.lista", version: "1", dueno: "cita", contrato: "test.v1", documento: "https://example.test/test", tipo: "lectura",
    acceso: "persona", visibilidad: "equipo", estabilidad: "estable", datos_personales: false, por_cliente: true, permisos: ["cita:leer"], consumidores: [] };
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, kid: "test",
    members: Object.fromEntries([...INSTALLED.keys()].map(id => [id, ["team"]])) });
  let pass = null, me = null;
  const server = createBffServer({ key: randomBytes(32), secret: "s".repeat(40), ownerIds: [owner], matrix, workspace: "demo",
    dist: await tempDir(t, "token-dist-"), personalTokens: true, membershipMode: "1", clientsPanel: "1",
    identity: { signer, isInternalRequest: async () => true } }, { db, now: () => now,
    catalogue: () => ({ oiksys_sha: "a".repeat(40), catalogo: { openapi: "3.1.0", info: { "x-oiksys-catalogo": "oiksys-capacidades.v1" },
      paths: { "/api/cita/v1/lista": { get: { operationId: "cita.lista", summary: "Synthetic", "x-oiksys-capacidad": capability } }, ...NAME_READS } } }),
    fetchImpl: async (url, options) => {
      pass = options.headers["x-oiksys-identity"];
      me = (await fetch(base + "/internal/identity/v1/me", { headers: { "x-oiksys-identity": pass } })).status;
      return Response.json({ served: true });
    } });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const answer = await fetch(base + "/api/kit/v1/capacidades/cita.lista/1", { headers: { authorization: "Bearer " + token.token } });
  t.diagnostic(`answer ${answer.status}, pass signed ${Boolean(pass)}, /me ${me}`);
  assert.equal(pass, null, "a pass for «cita» was signed and delivered");
  assert.equal(answer.status, 403);

  const read = () => { pass = me = null; return fetch(base + "/api/kit/v1/capacidades/cita.lista/1", { headers: { authorization: "Bearer " + token.token } }).then(r => r.status); };
  const grant = action => db.run(`INSERT INTO permisos_persona (user_id,app,action,clients,updated_by,updated_at) VALUES ($1,'cita',$2,'"*"',$3,0)`, [person, action, owner]);
  await wholeList(db, { people: [person] });
  await grant("leer");
  assert.deepEqual([await read(), pass], [403, null], "the application does not admit their role");
  await db.run("DELETE FROM permisos_persona");
  await wholeList(db, { people: [person] });
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [person, owner]);
  await grant("confirmar");
  assert.deepEqual([await read(), pass], [403, null], "they may use it, but not make this read");
  await grant("leer");
  assert.equal(await read(), 200);
  assert.ok(pass);
  assert.equal(me, 200, "whoever may use it reads it as before");

  for (const id of ["bff.my-name", "bff.my-team"]) {
    const names = await fetch(`${base}/api/kit/v1/capacidades/${id}/1`, { headers: { authorization: "Bearer " + token.token } });
    assert.deepEqual([names.status, await names.json()], [404, { error: { code: "not_found" } }], "names of people do not go out of the portal");
  }
});
