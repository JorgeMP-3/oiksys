import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createBffServer } from "../src/server.mjs";
import { close, emit, operate, pending, redeem, revoke, status } from "../src/auth-oidc/emergency.mjs";
import { SessionStore, tokenHash } from "../src/session-store.mjs";
import { OidcClient } from "../src/auth-oidc/client.mjs";
import { IDENTITY_MODULES, createIdentitySigner } from "../src/identity/jwt.mjs";
import { auditLog } from "../src/audit-log.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const ADMIN = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const KEY = randomBytes(32), signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, kid: "test", modules: { ...IDENTITY_MODULES, agente: ["team"] } }), matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));

async function fixture(t) {
  let time = Date.now();
  const now = () => time, db = await testDb(t), dist = await tempDir(t, "emergencia-"), plane = [];
  await mkdir(join(dist, "shell")); await writeFile(join(dist, "index.html"), "public");
  await writeFile(join(dist, "shell/index.html"), "shell");
  const client = new OidcClient({ secret: "synthetic-" + "x".repeat(40), internalOrigin: process.env.OIKSYS_IAM_TEST_ORIGIN ?? "http://127.0.0.1:1" });
  const server = createBffServer({ identity: { signer, isInternalRequest: async () => true }, oidc: { signIn: true, client }, dist, websDir: join(dist, "webs"), key: KEY, secret: "synthetic-" + "s".repeat(40),
    ownerIds: [ADMIN], matrix, workspace: "demo" }, { db, now, fetchImpl: async url => { plane.push(String(url)); return new Response("", { status: 401 }); } });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  for (const id of [ADMIN, OTHER]) {
    await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',$2)", [id, now()]);
    await db.run("INSERT INTO identities VALUES ($1,$2,false)", [id, id === ADMIN ? "Admin" : "Persona"]);
  }
  const request = (path, options = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: "manual", ...options });
  const issued = id => emit({ db, roles: server.roleStore, userId: id, now }), issue = async id => (await issued(id)).code;
  const consume = (code, origin = "https://oiksys.example") => request("/auth/callback", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ emergency: code }) });
  const cookieOf = response => response.headers.get("set-cookie").split(";")[0];
  const alive = async cookie => (await request("/auth/session", { headers: { cookie } })).status;
  const by = reference => ({ db, reference, now });
  return { db, request, issue, issued, consume, cookieOf, alive, by, roles: server.roleStore, now, plane, advance: ms => { time += ms; } };
}

test("local issue, single exchange and access without Authentik, with audit", async t => {
  const f = await fixture(t);
  assert.equal((await f.request("/auth/session")).status, 401);
  const start = await f.request("/auth/oidc/login"), destination = new URL(start.headers.get("location"));
  const flow = start.headers.get("set-cookie").split(";")[0];
  const oidc = await f.request("/auth/oidc/callback?" + new URLSearchParams({ state: destination.searchParams.get("state"), code: "synthetic" }), { headers: { cookie: flow } });
  assert.equal(oidc.status, 503);
  assert.equal((await f.consume("x".repeat(43))).status, 400);
  assert.equal((await f.request("/auth/callback", { method: "POST", headers: { origin: "https://oiksys.example", "content-type": "application/json" }, body: JSON.stringify({ user_id: ADMIN }) })).status, 400);
  await assert.rejects(f.issue(OTHER), /does not administer/);
  const code = await f.issue(ADMIN), rows = await f.db.query("SELECT * FROM emergency_codes");
  assert.equal(rows.length, 1); assert.notEqual(rows[0].id, code);
  assert.equal((await f.consume(code, "https://evil.test")).status, 403);
  const result = await f.consume(code);
  assert.equal(result.status, 200);
  const cookie = result.headers.get("set-cookie").split(";")[0];
  assert.match(result.headers.get("set-cookie"), /Secure; HttpOnly; SameSite=Lax/);
  assert.equal((await f.consume(code)).status, 400);
  const session = await f.request("/auth/session", { headers: { cookie } });
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.can_manage_roles, true);
  const today = await f.request("/api/sections/today", { headers: { cookie } });
  assert.deepEqual([today.status, await today.json()], [410, { error: { code: "section_retired", replacement: "/api/sections/plan" } }]);
  for (const section of ["notices", "notifications", "plan"]) {
    const response = await f.request(`/api/sections/${section}`, { headers: { cookie } });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: { code: "plane_link_required" } });
    assert.equal(response.headers.get("set-cookie"), null);
  }
  assert.equal((await f.request("/auth/plane/connect", { headers: { cookie } })).status, 409);
  assert.deepEqual(f.plane.filter(url => url.includes("/nexo/")), [], "without a token Plane is not called");
  assert.deepEqual(f.plane, [], "no Plane endpoint is called");
  assert.equal((await f.request("/auth/session", { headers: { cookie } })).status, 200);
  assert.equal((await f.request("/api/admin/audit", { headers: { cookie } })).status, 200);
  const verify = await f.request("/internal/auth/v1/verify", { headers: { cookie, "x-forwarded-method": "GET", "x-forwarded-uri": "/equipo/", "x-oiksys-module": "equipo" } });
  assert.equal(verify.status, 204);
  const signed = verify.headers.get("x-oiksys-identity");
  const me = () => f.request("/internal/identity/v1/me", { headers: { "x-oiksys-identity": signed } });
  assert.equal((await (await me()).json()).capabilities.manage_people, true);
  const log = await auditLog(f.db, { limit: 50, before: null });
  assert.deepEqual(log.entries.map(e => e.action), ["emergency_login", "emergency_issued"]);
  assert.equal(log.entries[0].actor, null); assert.equal(log.entries[0].target.id, ADMIN);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ADMIN]);
  assert.equal((await me()).status, 401);
  assert.equal((await f.request("/auth/session", { headers: { cookie } })).status, 401);
});

test("it expires, does not revive a deactivation and only allows one concurrent winner", async t => {
  const f = await fixture(t);
  const expired = await f.issue(ADMIN); f.advance(600_000);
  assert.equal((await f.consume(expired)).status, 400);
  const revoked = await f.issue(ADMIN);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ADMIN]);
  assert.equal((await f.consume(revoked)).status, 400);
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [ADMIN]);
  assert.equal((await f.consume(revoked)).status, 400);
  const one = await f.issue(ADMIN);
  const statuses = await Promise.all([f.consume(one), f.consume(one)]).then(results => results.map(r => r.status).sort());
  assert.deepEqual(statuses, [200, 400]);
});

test("withdrawing the permission invalidates both the link and the session", async t => {
  const f = await fixture(t);
  await f.db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,$3)", [OTHER, ADMIN, Date.now()]);
  const code = await f.issue(OTHER), result = await f.consume(code);
  assert.equal(result.status, 200);
  const cookie = result.headers.get("set-cookie").split(";")[0];
  const pending = await f.issue(OTHER);
  await f.db.run("UPDATE role_assignments SET role='studio' WHERE user_id=$1", [OTHER]);
  assert.equal((await f.consume(pending)).status, 400);
  assert.equal((await f.request("/auth/session", { headers: { cookie } })).status, 401);
});

test("the emergency session still administers, but does not open Agentes for whoever has agente · administrar", async t => {
  const f = await fixture(t);
  await f.db.run("INSERT INTO permisos_persona VALUES ($1,'agente','administrar','\"*\"',$1,1)", [ADMIN]);
  const cookie = (await f.consume(await f.issue(ADMIN))).headers.get("set-cookie").split(";")[0];
  const verify = (module, uri) => f.request("/internal/auth/v1/verify", { headers: { cookie, "x-forwarded-method": "GET", "x-forwarded-uri": uri, "x-oiksys-module": module } });
  assert.equal((await f.request("/api/admin/audit", { headers: { cookie } })).status, 200);
  assert.equal((await verify("equipo", "/equipo/")).status, 204);
  assert.equal((await verify("agente", "/api/agentes/v2/agents")).status, 403);
  await f.db.run("DELETE FROM permisos_persona WHERE user_id=$1", [ADMIN]);
  assert.equal((await verify("agente", "/api/agentes/v2/agents")).status, 204, "without the permission, as today");
});

// Each issuance has a non-secret reference; with it the owner reads, closes or revokes exactly that issuance.
const audit = async (db, reference) => (await db.query("SELECT action FROM oiksys_identity_audit WHERE issuance=$1 ORDER BY id", [reference])).map(r => r.action);
const noSecret = (report, ...secrets) => { for (const secret of secrets) assert.ok(!JSON.stringify(report).includes(secret), "no credential in the report"); };

test("an issue carries its reference in the code, the session and the audit; closing it after losing the answer", async t => {
  const f = await fixture(t);
  const { code, reference } = await f.issued(ADMIN);
  assert.match(reference, /^emg_[0-9a-f]{16}$/);
  assert.deepEqual((await f.db.query("SELECT issuance FROM emergency_codes")).map(r => r.issuance), [reference]);
  assert.deepEqual(await status(f.by(reference)), { issuance: reference, user_id: ADMIN, state: "usable", redeemed: false, code_rows: 1, session_rows: 0 });
  // The redeem commits and its response never reaches the browser: nobody holds the cookie.
  const lost = await f.consume(code);
  assert.equal(lost.status, 200);
  const cookie = f.cookieOf(lost);
  const open = await status(f.by(reference));
  assert.deepEqual(open, { issuance: reference, user_id: ADMIN, state: "redeemed_open", redeemed: true, code_rows: 0, session_rows: 1 });
  const closed = await close(f.by(reference));
  assert.deepEqual(closed, { issuance: reference, user_id: ADMIN, state: "closed", redeemed: true, code_rows: 0, session_rows: 0, sessions_removed: 1 });
  noSecret(closed, code, cookie.split("=")[1]);
  assert.equal(await f.alive(cookie), 401);
  assert.deepEqual(await audit(f.db, reference), ["emergency_issued", "emergency_login"]);
  // Closing is recorded on the issuance, not as a new audit action (oiksys.audit.v1 unchanged).
  assert.ok((await f.db.query("SELECT closed_at FROM emergency_issuances WHERE id=$1", [reference]))[0].closed_at);
  // Repeated: the same terminal state and nothing more removed.
  assert.deepEqual(await close(f.by(reference)), { ...closed, sessions_removed: 0 });
  assert.deepEqual(await audit(f.db, reference), ["emergency_issued", "emergency_login"]);
  // A redeem committed directly (no HTTP at all) is closable the same way.
  const other = await f.issued(ADMIN);
  const session = await redeem({ db: f.db, roles: f.roles, key: KEY, code: other.code, now: f.now });
  assert.equal(session.tokens.issuance, other.reference);
  assert.equal((await close(f.by(other.reference))).sessions_removed, 1);
  assert.deepEqual(await f.db.query("SELECT 1 FROM sessions WHERE id=$1", [session.id]), []);
});

test("closing an issue leaves the other sessions of the same person intact, the emergency ones too", async t => {
  const f = await fixture(t);
  const a = await f.issued(ADMIN), b = await f.issued(ADMIN);
  const first = f.cookieOf(await f.consume(a.code)), second = f.cookieOf(await f.consume(b.code));
  const sessions = async () => (await f.db.query("SELECT count(*)::int AS n FROM sessions"))[0].n;
  assert.equal(await sessions(), 2);
  assert.equal((await close(f.by(a.reference))).sessions_removed, 1);
  assert.equal(await f.alive(first), 401);
  assert.equal(await f.alive(second), 200);
  assert.equal(await sessions(), 1);
  assert.equal((await status(f.by(b.reference))).state, "redeemed_open");
  // Signing out from the browser also counts as closed; closing then removes nothing.
  assert.equal((await f.request("/auth/logout", { method: "POST", headers: { cookie: second, origin: "https://oiksys.example",
    "x-csrf-token": (await (await f.request("/auth/session", { headers: { cookie: second } })).json()).csrf_token } })).status, 200);
  assert.equal((await status(f.by(b.reference))).state, "closed");
  assert.equal((await close(f.by(b.reference))).sessions_removed, 0);
});

test("revoking an unused code only touches that code; expired it reads as expired", async t => {
  const f = await fixture(t);
  const a = await f.issued(ADMIN), b = await f.issued(ADMIN);
  const revoked = await revoke(f.by(a.reference));
  assert.deepEqual(revoked, { issuance: a.reference, user_id: ADMIN, state: "revoked", redeemed: false, code_rows: 0, session_rows: 0, codes_removed: 1 });
  noSecret(revoked, a.code);
  assert.equal((await f.consume(a.code)).status, 400);
  assert.deepEqual(await revoke(f.by(a.reference)), { ...revoked, codes_removed: 0 }, "repeated: same state");
  assert.deepEqual(await audit(f.db, a.reference), ["emergency_issued"]);
  assert.ok((await f.db.query("SELECT revoked_at FROM emergency_issuances WHERE id=$1", [a.reference]))[0].revoked_at);
  // The other issuance of the same person is still usable.
  assert.equal((await status(f.by(b.reference))).state, "usable");
  // Closing an unused code and revoking a redeemed one are refused, with the state and nothing changed.
  await assert.rejects(close(f.by(b.reference)), error => error.report?.state === "usable");
  const cookie = f.cookieOf(await f.consume(b.code));
  await assert.rejects(revoke(f.by(b.reference)), error => error.report?.state === "redeemed_open");
  assert.equal(await f.alive(cookie), 200);
  // Expired: unused past ten minutes, read as expired; revoking it removes nothing.
  const late = await f.issued(ADMIN);
  f.advance(600_000);
  assert.equal((await status(f.by(late.reference))).state, "expired");
  // Once the next issuance purges its row, it is still expired: this version recorded the purge.
  const purger = await f.issued(ADMIN);
  assert.deepEqual(await status(f.by(late.reference)), { issuance: late.reference, user_id: ADMIN, state: "expired", redeemed: false, code_rows: 0, session_rows: 0 });
  await revoke(f.by(purger.reference));
  assert.deepEqual(await revoke(f.by(late.reference)), { issuance: late.reference, user_id: ADMIN, state: "expired", redeemed: false,
    code_rows: 0, session_rows: 0, codes_removed: 0 });
  assert.equal((await f.consume(late.code)).status, 400);
  // A redeemed session past its eight hours is expired too until it is closed.
  f.advance(8 * 3600_000);
  assert.equal((await status(f.by(b.reference))).state, "expired");
  assert.equal((await close(f.by(b.reference))).state, "closed");
  await assert.rejects(status(f.by("emg_0000000000000000")), /unknown reference/);
  await assert.rejects(close(f.by("emg_x")), /invalid reference/);
});

// The redeem of the image before this one, verbatim: it ignores the issuance.
async function previousRedeem(f, code) {
  return f.db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
    const [record] = await tx.query("DELETE FROM emergency_codes WHERE id=$1 AND expires>$2 RETURNING user_id", [tokenHash(code), f.now()]);
    return new SessionStore({ db: tx, key: KEY, now: f.now }).create({ provider: "emergency", user: { id: record.user_id } });
  });
}

test("rollback: a code of schema 32 exchanged by the earlier image stays unknown, also on expiring; pending limits the rollback", async t => {
  const f = await fixture(t);
  const crossed = await f.issued(ADMIN);
  await f.issued(ADMIN); await f.issued(ADMIN); // two codes that only expire
  const session = await previousRedeem(f, crossed.code);
  assert.equal((await status(f.by(crossed.reference))).state, "unknown");
  f.advance(600_000);
  // Past the code's ten minutes its session is still live: the state must not turn into expired.
  assert.deepEqual(await status(f.by(crossed.reference)), { issuance: crossed.reference, user_id: ADMIN, state: "unknown", redeemed: false, code_rows: 0, session_rows: 0 });
  await assert.rejects(revoke(f.by(crossed.reference)), error => error.report?.state === "unknown");
  await assert.rejects(close(f.by(crossed.reference)), error => error.report?.state === "unknown");
  assert.equal((await f.db.query("SELECT 1 FROM sessions WHERE id=$1", [session.id])).length, 1, "nothing guessed, nothing removed");
  // The rollback precondition: every non-terminal issuance is listed by reference before switching.
  const later = await f.issued(ADMIN), live = f.cookieOf(await f.consume(later.code));
  const ready = await f.issued(ADMIN);
  const before = await pending({ db: f.db, now: f.now });
  assert.deepEqual(before, { usable: [ready.reference], redeemed_open: [later.reference], unknown: [crossed.reference], expired: 2, closed: 0, revoked: 0, rejected: 0 });
  await revoke(f.by(ready.reference)); await close(f.by(later.reference));
  // The gate needs all three lists empty: the crossed session is still live and unattributed, so the rollback stops here.
  const gate = await pending({ db: f.db, now: f.now });
  assert.deepEqual(gate, { usable: [], redeemed_open: [], unknown: [crossed.reference], expired: 2, closed: 1, revoked: 1, rejected: 0 });
  assert.notDeepEqual([gate.usable, gate.redeemed_open, gate.unknown], [[], [], []]);
  assert.equal((await f.db.query("SELECT 1 FROM sessions WHERE id=$1", [session.id])).length, 1);
  assert.equal(await f.alive(live), 401);
});

test("a rejected exchange stays rejected, with no session and single use; pending settles the expired ones", async t => {
  const f = await fixture(t);
  await f.db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,$3)", [OTHER, ADMIN, Date.now()]);
  const refused = await f.issued(OTHER);
  await f.db.run("UPDATE role_assignments SET role='studio' WHERE user_id=$1", [OTHER]);
  assert.equal((await f.consume(refused.code)).status, 400);
  assert.deepEqual(await status(f.by(refused.reference)), { issuance: refused.reference, user_id: OTHER, state: "rejected", redeemed: false, code_rows: 0, session_rows: 0 });
  // Single use: restoring the role does not bring the code back.
  await f.db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [OTHER]);
  assert.equal((await f.consume(refused.code)).status, 400);
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM sessions"))[0].n, 0);
  await assert.rejects(close(f.by(refused.reference)), error => error.report?.state === "rejected");
  assert.equal((await revoke(f.by(refused.reference))).codes_removed, 0);
  // An expired code still in the table: pending settles it, so the previous image's silent purge cannot make it unknown.
  const late = await f.issued(ADMIN);
  f.advance(600_000);
  assert.deepEqual(await pending({ db: f.db, now: f.now }), { usable: [], redeemed_open: [], unknown: [], expired: 1, closed: 0, revoked: 0, rejected: 1 });
  assert.deepEqual(await f.db.query("SELECT 1 FROM emergency_codes WHERE issuance=$1", [late.reference]), []);
  assert.equal((await status(f.by(late.reference))).state, "expired");
  // One instant for the whole read: a code that expires between the purge and its row's read is still usable then.
  const edge = await f.issued(ADMIN), [{ code_expires }] = await f.db.query("SELECT code_expires FROM emergency_issuances WHERE id=$1", [edge.reference]);
  let calls = 0;
  const report = await pending({ db: f.db, now: () => Number(code_expires) - (calls++ === 0 ? 1 : 0) });
  assert.deepEqual(report.usable, [edge.reference], "listed, so the gate stays closed");
  assert.equal((await f.db.query("SELECT 1 FROM emergency_codes WHERE issuance=$1", [edge.reference])).length, 1);
  await revoke(f.by(edge.reference));
  // Without that settling, the previous image's purge leaves it unknown.
  const unsettled = await f.issued(ADMIN);
  f.advance(600_000);
  await f.db.run("DELETE FROM emergency_codes WHERE expires<=$1", [f.now()]);
  assert.equal((await status(f.by(unsettled.reference))).state, "unknown");
});

test("a code issued by the earlier image, with no reference, can still be exchanged", async t => {
  const f = await fixture(t);
  const legacy = "l".repeat(43);
  await f.db.run("INSERT INTO emergency_codes VALUES ($1,$2,$3)", [tokenHash(legacy), ADMIN, f.now() + 600_000]);
  const response = await f.consume(legacy);
  assert.equal(response.status, 200);
  assert.equal(await f.alive(f.cookieOf(response)), 200);
  assert.deepEqual(await pending({ db: f.db, now: f.now }), { usable: [], redeemed_open: [], unknown: [], expired: 0, closed: 0, revoked: 0, rejected: 0 });
});

test("the command status|close|revoke|pending runs on the database alone and prints no credentials", async t => {
  const f = await fixture(t);
  const { code, reference } = await f.issued(ADMIN), cookie = f.cookieOf(await f.consume(code));
  const run = async (action, ref) => {
    const out = [], err = [];
    const exit = await operate(action, ref, { open: async () => ({ ...f.db, close: async () => {} }), out: line => out.push(line), err: line => err.push(line) });
    return { exit, out, err };
  };
  const closed = await run(close, reference);
  assert.deepEqual(closed, { exit: 0, err: [], out: [JSON.stringify({ issuance: reference, user_id: ADMIN, state: "closed", redeemed: true, code_rows: 0, session_rows: 0, sessions_removed: 1 })] });
  for (const secret of [code, cookie.split("=")[1], KEY.toString("base64url")]) assert.ok(!closed.out[0].includes(secret));
  const refused = await run(revoke, reference);
  assert.equal(refused.exit, 1);
  assert.equal(JSON.parse(refused.out[0]).refused, "already redeemed: close its session");
  assert.deepEqual(refused.err, ["already redeemed: close its session"]);
  assert.deepEqual((await run(status, "emg_0000000000000000")).err, ["unknown reference"]);
  assert.deepEqual(JSON.parse((await run(pending)).out[0]).closed, 1);
  // A driver error is not echoed.
  const broken = await operate(status, reference, { open: async () => ({ query: async () => { throw new Error("password=secret host=x"); }, close: async () => {} }),
    out: () => assert.fail("no output"), err: line => assert.equal(line, "database not available or internal error") });
  assert.equal(broken, 1);
});

test("status, close and revoke only read the configuration of the database and do not repeat errors of the environment", async t => {
  const { spawnSync } = await import("node:child_process");
  const dir = await tempDir(t, "emergencia-cli-");
  // No session key and no database password file: a branch that loaded the whole configuration would fail on the key.
  const env = { PATH: process.env.PATH, OIKSYS_PG_PASSWORD_FILE: join(dir, "missing-password") };
  for (const action of ["status", "close", "revoke"]) {
    const run = spawnSync(process.execPath, ["src/auth-oidc/emergency.mjs", action, "emg_0123456789abcdef"], { env, encoding: "utf8" });
    assert.equal(run.status, 1, action);
    assert.equal(run.stdout, "", action);
    assert.equal(run.stderr, "database configuration not available\n", action);
  }
  // With the database configuration complete and still no key file, it gets as far as the database (closed port here).
  const { createServer } = await import("node:net");
  const closed = createServer(); closed.listen(0, "127.0.0.1"); await once(closed, "listening");
  const port = closed.address().port; await new Promise(resolve => closed.close(resolve));
  const password = join(dir, "password"); await writeFile(password, "synthetic-password\n", { mode: 0o600 });
  const reached = spawnSync(process.execPath, ["src/auth-oidc/emergency.mjs", "status", "emg_0123456789abcdef"], { encoding: "utf8",
    env: { PATH: process.env.PATH, OIKSYS_PG_HOST: "127.0.0.1", OIKSYS_PG_PORT: String(port), OIKSYS_PG_PASSWORD_FILE: password } });
  assert.equal(reached.status, 1);
  assert.equal(reached.stdout, "");
  assert.equal(reached.stderr, "database not available or internal error\n", "past the configuration: no key file was needed");
  assert.ok(!reached.stderr.includes("synthetic-password"));
  const usage = spawnSync(process.execPath, ["src/auth-oidc/emergency.mjs", "close", "emg_x"], { env, encoding: "utf8" });
  assert.equal(usage.status, 2);
});
