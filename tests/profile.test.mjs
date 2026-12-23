import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { testDb } from "../test-support/pg.mjs";
import { handleProfile, ProfileStore, validateProfile, profileBlocks, recommendations, newsRecommendationId } from "../src/profile.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const apps = JSON.parse(await readFile(new URL("../content/apps.json", import.meta.url)));
const row = { error: null, total: 1, items: [{ name: "Sintético" }] };
const panel = { today: row, alerts: row, grapheus: row, crm: row };
const alice = "00000000-0000-4000-8000-000000000001", bob = "00000000-0000-4000-8000-000000000002";

test("perfil: opciones cerradas, límites y rechazo de PII o permisos", () => {
  assert.equal(validateProfile({ proposed_role: "accounts", apps: ["crm"] }).proposed_role, "accounts");
  for (const value of [{ role: "admin" }, { theme: "system" }, { background: "red" }, { proposed_department: "arbitrario" }, { email: "x@example.test" }, { userId: alice }, { permissions: ["admin"] }, { proposed_role: "owner" }, { apps: ["crm", "crm"] }, { interests: ["arbitrario"] }, { block_order: ["crm"] }, { dismissed: ["texto libre"] }, { dismissed: Array.from({ length: 201 }, (_, i) => `app:${i}`) }, null, [], { __proto__: null, proposed_role: "__proto__" }]) assert.throws(() => validateProfile(value));
});

test("perfil a bloques: orden por rol, selección y solo datos recibidos", () => {
  assert.deepEqual(profileBlocks({ proposed_role: "studio" }, panel), ["grapheus", "today", "alerts"]);
  assert.deepEqual(profileBlocks({ proposed_role: "management", apps: ["analysis"] }, panel), ["alerts", "today"]);
  assert.deepEqual(profileBlocks({ block_order: ["grapheus", "today"] }, panel), ["grapheus", "today"]);
  assert.deepEqual(profileBlocks({ block_order: [] }, panel), []);
  assert.deepEqual(profileBlocks({ proposed_role: "studio", apps: ["grapheus", "crm"] }, { today: { items: [] }, grapheus: { error: "forbidden", items: [] } }), []);
  assert.deepEqual(profileBlocks({}, { today: row, alerts: { ...row, items: [] } }), ["today"]);
  assert.deepEqual(profileBlocks({ status: "skipped" }, panel), ["today", "alerts", "grapheus"]);
  assert.deepEqual(profileBlocks({ proposed_role: "studio", apps: ["grapheus"] }, { pending: row, review: row, ready: row, today: row }), ["pending", "review", "today", "ready"]);
  assert.doesNotThrow(() => validateProfile({ block_order: ["today", "pending", "review", "grapheus", "ready", "alerts"] }));
});

test("recomendaciones: herramientas nuevas, intereses, releases, descartes estables y sin ejemplos", () => {
  const profile = { proposed_role: "management", apps: ["plane"], interests: ["automatizacion"] };
  const news = [{ app: "plane", repo: "synthetic/Plane", tag: "v1", title: "Novedad", url: "https://example.test/release", date: "2026-10-20" }];
  const result = recommendations(profile, apps, news);
  assert.ok(result.some(i => i.id === "app:mcp-claude"));
  assert.ok(!result.some(i => i.id === "app:grapheus"));
  assert.ok(result.some(i => i.id === newsRecommendationId("synthetic/Plane", "v1")));
  assert.ok(!recommendations(profile, apps, news, { example: true }).some(i => i.kind === "Novedad"));
  assert.deepEqual(recommendations({}, apps), []);
  const dismissed = result.map(i => i.id);
  assert.ok(recommendations({ ...profile, dismissed }, apps, news).every(i => !dismissed.includes(i.id)));
  const unicode = { ...news[0], tag: "versión-🎨-".repeat(80) };
  const [unicodeRecommendation] = recommendations(profile, apps, [unicode]).filter(i => i.kind === "Novedad");
  assert.ok(unicodeRecommendation.id.length < 64);
  assert.doesNotThrow(() => validateProfile({ ...profile, dismissed: [unicodeRecommendation.id] }));
  assert.equal(recommendations(profile, apps, [...news, ...news]).filter(i => i.kind === "Novedad").length, 1);
});

test("API perfil: identidad servidor, aislamiento entre usuarios, persistencia entre sesiones y borrado", async t => {
  const db = await testDb(t);
  const call = (method, userId, body) => handleProfile({ method, userId, body, db, csrfToken: "csrf-sintetico" });
  assert.equal((await call("GET", null)).status, 401);
  assert.equal((await call("GET", "correo@example.test")).status, 401);
  assert.deepEqual((await call("GET", alice)).body, { profile: null, csrf_token: "csrf-sintetico" });
  assert.equal((await call("PUT", alice, { status: "complete", proposed_role: "accounts", dismissed: ["app:mcp"] })).status, 200);
  assert.equal((await call("GET", bob)).body.profile, null);
  assert.equal((await call("PUT", bob, { userId: alice, proposed_role: "management" })).status, 400);
  assert.equal((await call("PUT", bob, { status: "skipped" })).status, 200);
  assert.equal((await new ProfileStore(db).getProfile(alice)).proposed_role, "accounts");
  assert.deepEqual((await call("GET", alice)).body.profile.dismissed, ["app:mcp"]);
  assert.equal((await handleProfile({ method: "GET", userId: alice, db, identity: { is_guest: true } })).body.profile.proposed_role, null);
  assert.equal((await handleProfile({ method: "PUT", userId: alice, body: { proposed_role: "admin" }, db, identity: { is_guest: true } })).status, 400);
  assert.equal((await handleProfile({ method: "PUT", userId: alice, body: { theme: "dark", background: "warm" }, db, identity: { is_guest: true } })).status, 200);
  assert.equal((await call("GET", alice)).body.profile.theme, "dark");
  assert.equal((await call("POST", alice)).status, 405);
  assert.equal((await call("DELETE", alice)).status, 200);
  assert.equal((await call("GET", alice)).body.profile, null);
  assert.equal((await call("GET", bob)).body.profile.status, "skipped");
  assert.deepEqual((await db.query("SELECT user_id FROM profiles")).map(r => r.user_id), [bob]);
});

test("preferencias duraderas en la base compartida, sin correo ni datos de sesión", async t => {
  const db = await testDb(t);
  await new ProfileStore(db).putProfile(alice, { status: "complete", proposed_department: "studio", theme: "dark", background: "cool" });
  // Another instance of the BFF opens its own store on the same database.
  const store = new ProfileStore(db);
  assert.equal((await store.getProfile(alice)).proposed_department, "studio");
  assert.equal((await store.getProfile(alice)).theme, "dark");
  assert.equal(await store.getProfile(bob), null);
  const columns = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name='profiles' ORDER BY ordinal_position");
  assert.deepEqual(columns.map(row => row.column_name), ["user_id", "data", "updated_at"]);
  await store.deleteProfile(alice);
  assert.equal((await db.query("SELECT count(*)::int AS total FROM profiles"))[0].total, 0);
});

test("PATCH preserves other fields and combines concurrent proposals", async t => {
  const db = await testDb(t), store = new ProfileStore(db);
  const patch = body => handleProfile({ method: "PATCH", userId: alice, body, db });
  await store.putProfile(alice, { theme: "dark", status: "complete" });
  await Promise.all([patch({ proposed_role: "paid" }), patch({ proposed_department: "studio" })]);
  let profile = await store.getProfile(alice);
  assert.equal(profile.proposed_role, "paid");
  assert.equal(profile.proposed_department, "studio");
  assert.equal(profile.theme, "dark");
  await store.putProfile(alice, { ...profile, theme: "light" });
  await patch({ proposed_role: "accounts" });
  profile = await store.getProfile(alice);
  assert.equal(profile.theme, "light");
  assert.equal(profile.proposed_role, "accounts");
  const stale = { ...profile, theme: "dark" };
  await patch({ proposed_role: "studio" });
  await store.putProfile(alice, stale);
  profile = await store.getProfile(alice);
  assert.equal(profile.theme, "dark");
  assert.equal(profile.proposed_role, "accounts", "a later stale PUT still replaces the entire profile");
  const created = await handleProfile({ method: "PATCH", userId: bob, body: { proposed_department: "paid" }, db });
  assert.equal(created.body.profile.proposed_department, "paid");
  assert.equal(created.body.profile.status, "new");
});

// #1396: in production a PATCH stored the profile as an array ([object, "{…}", "{…}"]: postgres.js encoded the jsonb
// parameter again), and every later read of that person's profile answered 503.
test("perfil (#1396): un perfil guardado como array se lee mezclado, y el siguiente PATCH lo deja en objeto", async t => {
  const db = await testDb(t);
  const store = new ProfileStore(db);
  await store.putProfile(alice, { proposed_role: "accounts" });
  const broken = JSON.stringify([{ proposed_role: "accounts", theme: "dark" }, JSON.stringify({ proposed_role: "paid" }), JSON.stringify({ proposed_department: "studio" })]);
  await db.run("UPDATE profiles SET data=$2 WHERE user_id=$1", [alice, broken]);
  const read = await handleProfile({ method: "GET", userId: alice, db, csrfToken: "c" });
  assert.equal(read.status, 200);
  assert.equal(read.body.profile.proposed_role, "paid");
  assert.equal(read.body.profile.proposed_department, "studio");
  const patched = await handleProfile({ method: "PATCH", userId: alice, body: { proposed_role: "studio" }, db });
  assert.equal(patched.status, 200);
  const [row] = await db.query("SELECT data FROM profiles WHERE user_id=$1", [alice]);
  const stored = JSON.parse(row.data);
  assert.equal(Array.isArray(stored), false);
  assert.equal(stored.proposed_role, "studio");
  assert.equal(stored.proposed_department, "studio");
});
