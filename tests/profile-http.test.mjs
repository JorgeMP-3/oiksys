// Real BFF with its own database and a synthetic /nexo/me; it uses no credentials or live services.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { PUBLIC_ORIGIN, INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const alice = "00000000-0000-4000-8000-000000000001";
const bob = "00000000-0000-4000-8000-000000000002";
const owner = "00000000-0000-4000-8000-000000000003";
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));

async function fixture(t) {
  const directory = await tempDir(t, "n5-http-");
  let clock = Date.now();
  const identities = new Map(), calls = [];
  const db = await testDb(t);
  const server = createBffServer({ websDir: join(directory, "webs"), dist: directory,
    key: randomBytes(32), secret: "synthetic-client-secret-for-n5-tests-only", ownerIds: [owner], matrix, workspace: "ejemplo" }, {
    db, now: () => clock,
    fetchImpl: async (url, options) => {
      assert.equal(url, INTERNAL_ORIGIN + "/nexo/me?workspace=ejemplo");
      const token = options.headers.authorization.slice("Bearer ".length);
      const identity = identities.get(token); calls.push(token);
      if (!identity) return Response.json({ error: "invalid_token" }, { status: 401 });
      return Response.json({ schema_version: "nexo-me.v1", user: { id: identity.id, display_name: "Ficticio" },
        workspace: { slug: "ejemplo", role: identity.plane_role } });
    },
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const login = (id, plane_role = 15) => {
    const access_token = randomBytes(16).toString("hex");
    identities.set(access_token, { id, plane_role });
    return server.sessionStore.create({ access_token, refresh_token: "synthetic-refresh", expires_at: clock + 3600_000, user: { id } });
  };
  async function request(session, method = "GET", { body, raw, headers = {}, path = "/api/profile", csrf = true } = {}) {
    const response = await fetch(origin + path, { method, headers: {
      ...(session ? { cookie: `__Host-nexo=${session.cookie}` } : {}),
      ...(!["GET", "HEAD"].includes(method) && csrf && session ? { origin: PUBLIC_ORIGIN, "x-csrf-token": session.csrf } : {}),
      ...(body !== undefined || raw !== undefined ? { "content-type": "application/json" } : {}), ...headers,
    }, ...(raw !== undefined || body !== undefined ? { body: raw ?? JSON.stringify(body) } : {}) });
    const value = await response.json();
    return { status: response.status, headers: response.headers, body: value };
  }
  return { server, login, request, identities, calls, advance: ms => { clock += ms; } };
}

test("HTTP profile: signing in is required, the CSRF comes from the session and the answers are private", async t => {
  const f = await fixture(t);
  for (const method of ["GET", "PUT", "PATCH", "DELETE"]) assert.equal((await f.request(null, method, { body: ["PUT", "PATCH"].includes(method) ? {} : undefined })).status, 401);
  const session = await f.login(alice);
  const auth = await f.request(session, "GET", { path: "/auth/session" });
  assert.equal(auth.body.user.id, alice);
  assert.equal(auth.body.csrf_token, session.csrf);
  const result = await f.request(session);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { profile: null, csrf_token: session.csrf });
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.match(result.headers.get("content-type"), /application\/json/);
  assert.equal(result.headers.get("access-control-allow-origin"), null);
  assert.match(result.headers.get("content-security-policy"), /default-src 'self'/);
});

test("HTTP profile: isolation by verified UUID, and preferences shared between a person's own sessions", async t => {
  const f = await fixture(t), a = await f.login(alice), b = await f.login(bob), anotherA = await f.login(alice);
  const profile = { status: "complete", proposed_role: "admin", proposed_department: "studio", theme: "dark", background: "cool", dismissed: ["app:mcp"] };
  assert.equal((await f.request(a, "PUT", { body: profile })).status, 200);
  const patched = await f.request(a, "PATCH", { body: { proposed_role: "paid" } });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.profile.proposed_role, "paid");
  assert.equal(patched.body.profile.theme, "dark");
  assert.equal(patched.body.profile.proposed_department, "studio");
  assert.equal((await f.request(b)).body.profile, null);
  const own = await f.request(anotherA, "GET", { path: `/api/profile?user_id=${bob}`, headers: { "x-user-id": bob, "x-user-email": "fake@example.test" } });
  assert.equal(own.body.profile.theme, "dark");
  assert.deepEqual(own.body.profile.dismissed, ["app:mcp"]);
  assert.equal((await f.request(a, "PUT", { body: { ...profile, userId: bob } })).status, 400);
  assert.equal((await f.request(a, "PUT", { body: { ...profile, role: "admin" } })).status, 400);
  assert.equal((await f.request(a, "GET", { path: "/auth/session" })).body.user.role, null);
  assert.equal((await f.server.db.query("SELECT count(*)::int AS total FROM role_assignments"))[0].total, 0);
  assert.equal((await f.request(b, "PUT", { body: { status: "skipped", theme: "light" } })).status, 200);
  assert.equal((await f.request(a, "DELETE")).status, 200);
  assert.equal((await f.request(anotherA)).body.profile, null);
  assert.equal((await f.request(b)).body.profile.status, "skipped");
});

test("HTTP profile: concurrent DELETE and PATCH serialize across PostgreSQL connections", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "requires independent PostgreSQL connections",
  timeout: 20_000,
}, async t => {
  const f = await fixture(t), writer = await f.login(alice), reset = await f.login(alice);
  assert.equal((await f.request(writer, "PUT", { body: { theme: "dark" } })).status, 200);

  const db = f.server.db, transaction = db.tx;
  let deletion, deleteCanProceed;
  db.tx = callback => transaction(tx => {
    const afterProfileStatement = execute => async (sql, params) => {
      const result = await execute(sql, params);
      if (deletion || !/\bprofiles\b/i.test(sql)) return result;

      // Pause PATCH at its first profile statement. A second connection checks whether DELETE would wait.
      try {
        await db.query("SELECT user_id FROM profiles WHERE user_id=$1 FOR UPDATE NOWAIT", [alice]);
        deleteCanProceed = true;
      } catch (error) {
        if (error.code !== "55P03") throw error;
        deleteCanProceed = false;
      }
      deletion = f.request(reset, "DELETE");
      if (deleteCanProceed) await deletion;
      return result;
    };
    return callback({ ...tx, run: afterProfileStatement(tx.run), query: afterProfileStatement(tx.query) });
  });

  const patched = await f.request(writer, "PATCH", { body: { proposed_role: "paid" } });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.profile.proposed_role, "paid");
  assert.equal((await deletion).status, 200);
  const latest = await f.request(reset);
  assert.equal(latest.status, 200);
  if (deleteCanProceed) {
    assert.deepEqual(latest.body.profile, patched.body.profile);
  } else {
    assert.equal(patched.body.profile.theme, "dark");
    assert.equal(latest.body.profile, null);
  }
});

test("HTTP profile: PUT and DELETE refuse another Origin and a CSRF that is missing, wrong or of another session", async t => {
  const f = await fixture(t), a = await f.login(alice), b = await f.login(bob);
  assert.equal((await f.request(a, "PUT", { body: { theme: "dark" } })).status, 200);
  const attacks = [
    { csrf: false }, { headers: { "x-csrf-token": "incorrecto" } }, { headers: { "x-csrf-token": b.csrf } },
    ...["https://evil.test", "https://oiksys.example.evil.test", "http://oiksys.example", "null", ""].map(origin => ({ headers: { origin } })),
  ];
  for (const method of ["PUT", "PATCH", "DELETE"]) for (const attack of attacks) {
    const result = await f.request(a, method, { body: method === "PUT" ? { theme: "light" } : method === "PATCH" ? { proposed_role: "paid" } : undefined, ...attack });
    assert.equal(result.status, 403);
    assert.equal((await f.request(a)).body.profile.theme, "dark");
  }
});

test("HTTP profile: bounded JSON, closed options and other methods without a change", async t => {
  const f = await fixture(t), a = await f.login(alice);
  assert.equal((await f.request(a, "PUT", { body: { status: "complete", interests: ["automatizacion"] } })).status, 200);
  for (const [options, expected] of [
    [{ raw: "{" }, 400], [{ body: { email: "fake@example.test" } }, 400], [{ body: { apps: ["desconocida"] } }, 400],
    [{ body: null }, 400], [{ body: [], headers: { "content-type": "text/plain" } }, 415],
    [{ raw: JSON.stringify({ dismissed: ["a".repeat(17000)] }) }, 413],
  ]) assert.equal((await f.request(a, "PUT", options)).status, expected);
  assert.equal((await f.request(a, "POST", { body: {} })).status, 405);
  assert.equal((await f.request(a, "PATCH", { body: { theme: "dark" } })).status, 400);
  assert.equal((await f.request(a, "PATCH", { body: { proposed_role: "owner" } })).status, 400);
  assert.deepEqual((await f.request(a)).body.profile.interests, ["automatizacion"]);
});

test("HTTP profile: a native guest stays Cliente, proposes no role and keeps personal preferences", async t => {
  const f = await fixture(t), guest = await f.login(alice, 5);
  const auth = await f.request(guest, "GET", { path: "/auth/session" });
  assert.equal(auth.body.user.is_guest, true);
  assert.equal(auth.body.user.role, "client");
  assert.equal(auth.body.user.can_manage_roles, false);
  assert.equal((await f.request(guest, "PATCH", { body: { proposed_role: null } })).status, 400);
  assert.equal((await f.request(guest, "PUT", { body: { proposed_role: "admin" } })).status, 400);
  assert.equal((await f.request(guest, "PUT", { body: { proposed_department: "studio" } })).status, 400);
  assert.equal((await f.request(guest, "PUT", { body: { status: "complete", theme: "dark", background: "warm", interests: ["resultados"] } })).status, 200);
  assert.equal((await f.request(guest)).body.profile.theme, "dark");
});

test("HTTP profile: a revoked token, a changed identity or an expired session do not reach the preferences", async t => {
  const f = await fixture(t), a = await f.login(alice);
  assert.equal((await f.request(a, "PUT", { body: { theme: "dark" } })).status, 200);
  f.identities.set(a.tokens.access_token, { id: bob, plane_role: 15 });
  assert.equal((await f.request(a)).status, 401);
  const b = await f.login(bob);
  f.identities.delete(b.tokens.access_token);
  assert.equal((await f.request(b)).status, 401);
  const expired = await f.login(alice);
  f.advance(9 * 3600_000);
  assert.equal((await f.request(expired, "PUT", { body: { theme: "light" } })).status, 401);
  assert.equal((await f.server.db.query("SELECT data::json->>'theme' AS theme FROM profiles WHERE user_id=$1", [alice]))[0].theme, "dark");
});
