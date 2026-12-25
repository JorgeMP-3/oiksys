import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createBffServer } from "../src/server.mjs";
import { MATRIX } from "../src/installation-roles.mjs";
import { INSTALLATION } from "../src/installation.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("with Plane, marks only identify their own source and person, local work stays off", async t => {
  const tokens = new Map(), db = await testDb(t), owner = randomUUID(), colleague = randomUUID();
  const server = createBffServer({ key: randomBytes(32), secret: randomBytes(32).toString("hex"),
    ownerIds: [owner], workspace: "demo", dist: await tempDir(t, "later-"), matrix: MATRIX }, {
    db, fetchImpl: async (url, options) => {
      // Only the regular session check contacts the identity provider.
      assert.ok(String(url).includes("/me"));
      const id = tokens.get(options.headers.authorization.slice(7));
      return Response.json({ schema_version: "nexo-me.v1", user: { id, display_name: "Persona" },
        workspace: { slug: "demo", role: 15 }, projects: [] });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  async function signIn(id) {
    const access_token = randomUUID();
    tokens.set(access_token, id);
    const session = await server.sessionStore.create({ user: { id }, access_token, refresh_token: randomUUID(),
      expires_at: Date.now() + 3600000, scope: "nexo" });
    return async (path, body, status = 200) => {
      const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/work/v1/" + path, {
        method: body === undefined ? "GET" : "POST", body: JSON.stringify(body),
        headers: { cookie: "__Host-nexo=" + session.cookie, "x-csrf-token": session.csrf,
          origin: INSTALLATION.origin, "content-type": "application/json" },
      });
      assert.equal(response.status, status);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return response.json();
    };
  }
  const mine = await signIn(owner), theirs = await signIn(colleague);
  const id = "part/á+b:%2F?c", until = "2099-12-01", key = encodeURIComponent(id);
  const path = "future-1/" + key + "/later";
  assert.deepEqual(await mine(path, { until }), { schema_version: "oiksys-work.v1", id, revision: null });
  await mine("tasks/" + key + "/later", { until });
  await theirs(path, { until: "2099-12-03" });
  await mine(path, { until: "2099-12-04" });
  const again = await signIn(owner);
  assert.deepEqual((await again("later")).items, [
    { source: "future-1", id, until: "2099-12-04" }, { source: "tasks", id, until },
  ]);
  await again(path, { until: null });
  await again(path, { until: null });
  assert.deepEqual((await mine("later")).items, [{ source: "tasks", id, until }]);
  assert.deepEqual((await theirs("later")).items, [{ source: "future-1", id, until: "2099-12-03" }]);
  for (const bad of ["tasks/%00", "tasks/%E0%A4", "tasks/%20", "tasks/" + "a".repeat(513), "a:b/thing"]) {
    await mine(bad + "/later", { until }, 422);
  }
  await mine(path, { until, note: "not saved" }, 422);
  for (const path of ["people", "todos", "todos?client=whatever"]) await mine(path, undefined, 404);
  for (const path of ["todos", "todos/unknown/assign", "todos/unknown/done", "todos/unknown/later", "tasks/unknown/done"]) {
    await mine(path, { until }, 404);
  }
  assert.equal((await db.query("SELECT * FROM work_todos")).length, 0);
});
