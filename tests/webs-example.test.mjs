// The proposal's extra state is only on the example server. Exercise the same roles and API as the screen.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { account } from "../test-support/work-pages.mjs";

test("the agency can request changes, later decide, and restart without retaining grants or storage limits", async t => {
  const example = await startExample({ port: 0 });
  t.after(() => example.close());
  const admin = await account(example.address, "admin"), studio = await account(example.address, "studio"), manager = await account(example.address, "management");
  const list = await manager.json("/api/webs");
  assert.equal(list.webs.length, 4);
  const api = "/api/webs/escapada-salina", version = api + "/versions/v2", decisions = version + "/decisions";
  assert.deepEqual((await manager.json(api)).versions.map((v) => v.state), ["propuesta", "cambios"]);
  const changes = { state: "cambios", expected_state: "propuesta", comment: "Que se vea la fecha." };
  await studio.json(decisions, changes, 403);
  await manager.json(decisions, changes);
  const result = await studio.json(version);
  assert.equal(result.version.state, "cambios");
  assert.equal(result.decisions.at(-1).comment, changes.comment);
  assert.ok(result.decisions.at(-1).actor_name);
  await manager.json(decisions, { ...changes, state: "aprobada" }, 409);
  await manager.json(decisions, { state: "aprobada", expected_state: "cambios", comment: "Resuelto" });
  assert.equal((await studio.json(version)).version.state, "aprobada");
  const preview = await fetch(result.version.preview_url);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get("content-security-policy"), /sandbox allow-scripts/);
  assert.equal(preview.headers.get("set-cookie"), null);
  const html = await preview.text();
  assert.match(html, /<!doctype html>/i);
  assert.doesNotMatch(html, /company-brand\.css/);
  for (const address of ["/next/webs/", "/next/webs/index.html"]) {
    const portal = await manager.request(address);
    assert.ok(portal.headers.get("content-security-policy").includes(`frame-src ${example.address}/__vista`), address);
    const data = JSON.parse(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/.exec(await portal.text())[1]);
    assert.equal(data.vista, example.address + "/__vista", address);
  }
  const settings = await admin.json("/api/webs/admin");
  const permissions = structuredClone(settings.permissions);
  permissions.read.all_internal = false;
  await admin.json("/api/webs/admin", { expected_revision: settings.revision, storage_warning_bytes: 1, permissions, comment: "Prueba de permisos" }, 200, "PUT");
  await studio.json("/api/webs", undefined, 403);
  await admin.json("/demo/restart", {});
  assert.equal((await studio.json(version)).version.state, "propuesta");
  assert.equal((await admin.json("/api/webs/admin")).storage_warning_bytes, settings.storage_warning_bytes);
});
